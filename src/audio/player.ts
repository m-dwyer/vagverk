import type { TableData } from '../dsp/table.ts';
import { midiToHz } from '../model/pitch.ts';
import { createFx, type Fx, type FxSettings } from './fx.ts';
import type { StackData } from './stack-renderer.ts';
import workletUrl from './table.worklet.ts?worker&url';
import type { VoiceMessage, VoiceTable } from './table-voice.ts';

export interface Player {
  setLoop(samples: Float64Array, cycles: number, fileMidi: number): void; // 48 kHz mono loop
  setTable(data: TableData | null, hz: number): void; // null: back to the single loop
  setPosition(p: number): void; // 0..1
  setScan(rate: number): void; // Hz, 0: manual
  setSmooth(on: boolean): void;
  onPosition(listener: (p: number) => void): void; // while scanning
  setLong(data: StackData | null): void; // takes priority over the table and the single loop
  loopPhase(): number; // 0..1 position within the long loop, 0 when silent
  setFx(settings: FxSettings): void;
  playShot(samples: Float64Array): void; // 48 kHz mono, once, leaving held notes alone
  stopShot(): void;
  noteOn(midi: number): void;
  noteOff(): void;
  wake(): void; // within a gesture, ahead of a note that starts later
  setVolume(value: number): void; // 0..1
  phase(): number; // 0..1 position within one cycle, 0 when silent
  readonly supported: boolean;
}

interface Loop {
  samples: Float64Array;
  cycles: number;
  midi: number;
  buffer: AudioBuffer | null;
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  midi: number;
  rate: number;
  startTime: number;
  startOffset: number;
  cycleSeconds: number;
}

interface Long {
  data: StackData;
  buffer: AudioBuffer | null;
}

interface LongVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  midi: number;
  rate: number;
  startTime: number;
  startOffset: number;
  duration: number;
}

interface TableNode {
  node: AudioWorkletNode;
  gain: GainNode;
}

interface TableNote {
  midi: number;
  startTime: number;
}

const SAMPLE_RATE = 48000;
const CROSSFADE = 0.025;
const RELEASE = 0.03;
const LONG_CROSSFADE = 0.04;
const SHOT_FADE = 0.003;
/** Extra time before the worklet stops rendering, so the gain has surely closed. */
const IDLE_MARGIN = 0.05;

export function createPlayer(): Player {
  const supported = typeof AudioContext !== 'undefined';
  let ctx: AudioContext | null = null;
  let bus: GainNode | null = null; // every voice plays into this, ahead of the effects
  let master: GainNode | null = null; // volume
  let loop: Loop | null = null;
  let voice: Voice | null = null;
  let volume = 0.6;
  let held: number | null = null;
  let table: VoiceTable | null = null;
  let tableNode: TableNode | null = null;
  let tableNote: TableNote | null = null;
  let worklet: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let position = 0;
  let scanRate = 0;
  let smooth = true;
  let positionListener: ((p: number) => void) | null = null;
  let long: Long | null = null;
  let longVoice: LongVoice | null = null;
  let fx: Fx | null = null;
  let fxSettings: FxSettings | null = null;
  let shot: Pick<Voice, 'source' | 'gain'> | null = null;
  let shotBuffer: { samples: Float64Array; buffer: AudioBuffer } | null = null;

  const masterGain = () => volume * volume * 0.5;

  function ramp(param: AudioParam, target: number, now: number, seconds: number): void {
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
    param.linearRampToValueAtTime(target, now + seconds);
  }

  function ensureContext(): AudioContext {
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = masterGain();
      master.connect(ctx.destination);
      bus = ctx.createGain();
      fx = createFx(ctx);
      bus.connect(fx.input);
      fx.output.connect(master);
      if (fxSettings) fx.set(fxSettings);
    }
    return ctx;
  }

  function buildBuffer(context: AudioContext, samples: Float64Array): AudioBuffer {
    const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(samples), 0);
    return buffer;
  }

  function loopPhase(): number {
    if (!ctx || !longVoice) return 0;
    const elapsed = ctx.currentTime - longVoice.startTime;
    return ((elapsed * longVoice.rate + longVoice.startOffset) / longVoice.duration) % 1;
  }

  function phase(): number {
    const note = longVoice ?? tableNote;
    if (ctx && note) {
      const cycles = (ctx.currentTime - note.startTime) * midiToHz(note.midi);
      return Math.max(1e-6, cycles % 1);
    }
    if (!ctx || !voice) return 0;
    const elapsed = ctx.currentTime - voice.startTime;
    return ((elapsed * voice.rate + voice.startOffset) / voice.cycleSeconds) % 1;
  }

  function release(old: Pick<Voice, 'source' | 'gain'>, now: number, seconds: number): void {
    ramp(old.gain.gain, 0, now, seconds);
    old.source.stop(now + seconds);
  }

  function stopShot(): void {
    if (!ctx || !shot) return;
    release(shot, ctx.currentTime, SHOT_FADE);
    shot = null;
  }

  function playShot(samples: Float64Array): void {
    if (!supported) return;
    const context = ensureContext();
    void context.resume();
    if (!bus) return;
    if (shotBuffer?.samples !== samples) {
      shotBuffer = { samples, buffer: buildBuffer(context, samples) };
    }
    stopShot();

    const source = context.createBufferSource();
    source.buffer = shotBuffer.buffer;
    const gain = context.createGain();
    source.connect(gain);
    gain.connect(bus);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    shot = { source, gain };
  }

  function closeLong(seconds: number): void {
    if (!ctx || !longVoice) return;
    release(longVoice, ctx.currentTime, seconds);
    longVoice = null;
  }

  function startLong(midi: number): void {
    if (!ctx || !bus || !long) return;
    const { data } = long;
    if (!long.buffer) {
      long.buffer = ctx.createBuffer(2, data.left.length, SAMPLE_RATE);
      long.buffer.getChannelData(0).set(data.left);
      long.buffer.getChannelData(1).set(data.right);
    }
    const buffer = long.buffer;
    const now = ctx.currentTime;
    const startOffset = loopPhase() * buffer.duration;
    const rate = 2 ** ((midi - data.midi) / 12);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(bus);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };

    ramp(gain.gain, 1, now, LONG_CROSSFADE);
    source.start(now, startOffset);
    closeLong(LONG_CROSSFADE);
    if (voice) release(voice, now, LONG_CROSSFADE);
    voice = null;
    closeTable(LONG_CROSSFADE);
    longVoice = {
      source,
      gain,
      midi,
      rate,
      startTime: now,
      startOffset,
      duration: buffer.duration,
    };
  }

  function startVoice(midi: number): void {
    if (!ctx || !bus || !loop) return;
    loop.buffer ??= buildBuffer(ctx, loop.samples);
    const buffer = loop.buffer;
    const now = ctx.currentTime;
    const startOffset = (phase() / loop.cycles) * buffer.duration;
    const rate = 2 ** ((midi - loop.midi) / 12);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(bus);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };

    const fade = longVoice ? LONG_CROSSFADE : CROSSFADE;
    ramp(gain.gain, 1, now, fade);
    source.start(now, startOffset);
    if (voice) release(voice, now, fade);
    closeTable(fade);
    closeLong(fade);
    voice = {
      source,
      gain,
      midi,
      rate,
      startTime: now,
      startOffset,
      cycleSeconds: buffer.duration / loop.cycles,
    };
  }

  const send = (message: VoiceMessage) => tableNode?.node.port.postMessage(message);

  function setParam(name: 'frequency' | 'position', value: number): void {
    const param = tableNode?.node.parameters.get(name);
    if (ctx && param) param.setValueAtTime(value, ctx.currentTime);
  }

  function startTable(midi: number): void {
    if (!ctx || !tableNode) return;
    const now = ctx.currentTime;
    clearTimeout(idleTimer);
    setParam('frequency', midiToHz(midi));
    send({ type: 'active', on: true });
    const fade = longVoice ? LONG_CROSSFADE : CROSSFADE;
    ramp(tableNode.gain.gain, 1, now, fade);
    if (voice) release(voice, now, fade);
    voice = null;
    closeLong(fade);
    tableNote = { midi, startTime: tableNote?.startTime ?? now };
  }

  function closeTable(seconds: number): void {
    if (!ctx || !tableNode || !tableNote) return;
    ramp(tableNode.gain.gain, 0, ctx.currentTime, seconds);
    tableNote = null;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => send({ type: 'active', on: false }),
      (seconds + IDLE_MARGIN) * 1000,
    );
  }

  async function loadWorklet(context: AudioContext, output: GainNode): Promise<void> {
    worklet = 'loading';
    try {
      await context.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(context, 'vagverk-table', {
        numberOfInputs: 0,
        outputChannelCount: [1],
      });
      const gain = context.createGain();
      gain.gain.value = 0;
      node.connect(gain);
      gain.connect(output);
      node.port.onmessage = (event: MessageEvent<{ position: number }>) => {
        if (scanRate > 0 && tableNote) positionListener?.(event.data.position);
      };
      tableNode = { node, gain };
      worklet = 'ready';
    } catch {
      worklet = 'failed';
      if (!long && held !== null && !voice) startVoice(held);
      return;
    }
    setParam('position', position);
    send({ type: 'smooth', on: smooth });
    send({ type: 'scan', rate: scanRate });
    if (table) send({ type: 'table', ...table });
    if (table && !long && held !== null) startTable(held);
  }

  function play(midi: number): void {
    if (long) {
      startLong(midi);
    } else if (!table || worklet === 'failed') {
      startVoice(midi);
    } else if (worklet === 'ready') {
      startTable(midi);
    } else {
      // A loop that is already sounding follows the keys until the worklet is ready.
      if (voice || longVoice) startVoice(midi);
      if (worklet === 'idle' && ctx && bus) void loadWorklet(ctx, bus);
    }
  }

  return {
    supported,
    setLoop(samples, cycles, fileMidi) {
      if (!supported) return;
      if (loop && loop.samples === samples && loop.midi === fileMidi) return;
      loop = { samples, cycles, midi: fileMidi, buffer: ctx ? buildBuffer(ctx, samples) : null };
      if (voice) startVoice(voice.midi);
    },
    setTable(data, hz) {
      if (!supported) return;
      table = data ? { count: data.count, mips: data.mips, hz } : null;
      if (table) send({ type: 'table', ...table });
      // The long loop has priority: a new table must not restart it.
      if (long || held === null) return;
      if (table) {
        if (!tableNote) play(held);
      } else if (!voice) {
        startVoice(held);
      }
    },
    setLong(data) {
      if (!supported || data === (long?.data ?? null)) return;
      long = data ? { data, buffer: null } : null;
      if (held !== null) play(held);
    },
    loopPhase,
    playShot,
    stopShot,
    setFx(settings) {
      fxSettings = { ...settings };
      fx?.set(fxSettings);
    },
    setPosition(p) {
      position = Math.min(1, Math.max(0, p));
      setParam('position', position);
      send({ type: 'seek' });
    },
    setScan(rate) {
      scanRate = rate;
      send({ type: 'scan', rate });
    },
    setSmooth(on) {
      smooth = on;
      send({ type: 'smooth', on });
    },
    onPosition(listener) {
      positionListener = listener;
    },
    wake() {
      if (supported) void ensureContext().resume();
    },
    noteOn(midi) {
      if (!supported) return;
      void ensureContext().resume();
      held = midi;
      play(midi);
    },
    noteOff() {
      held = null;
      if (!ctx) return;
      closeTable(RELEASE);
      closeLong(RELEASE);
      if (!voice) return;
      release(voice, ctx.currentTime, RELEASE);
      voice = null;
    },
    setVolume(value) {
      if (!supported) return;
      volume = Math.min(1, Math.max(0, value));
      if (!ctx || !master) return;
      const now = ctx.currentTime;
      const current = master.gain.value;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(current, now);
      master.gain.setTargetAtTime(masterGain(), now, 0.015);
    },
    phase,
  };
}
