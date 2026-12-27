export interface Player {
  setLoop(samples: Float64Array, cycles: number, fileMidi: number): void; // 48 kHz mono loop
  noteOn(midi: number): void;
  noteOff(): void;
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

const SAMPLE_RATE = 48000;
const CROSSFADE = 0.025;
const RELEASE = 0.03;

export function createPlayer(): Player {
  const supported = typeof AudioContext !== 'undefined';
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let loop: Loop | null = null;
  let voice: Voice | null = null;
  let volume = 0.6;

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
    }
    return ctx;
  }

  function buildBuffer(context: AudioContext, samples: Float64Array): AudioBuffer {
    const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(samples), 0);
    return buffer;
  }

  function phase(): number {
    if (!ctx || !voice) return 0;
    const elapsed = ctx.currentTime - voice.startTime;
    return ((elapsed * voice.rate + voice.startOffset) / voice.cycleSeconds) % 1;
  }

  function release(old: Voice, now: number, seconds: number): void {
    ramp(old.gain.gain, 0, now, seconds);
    old.source.stop(now + seconds);
  }

  function startVoice(midi: number): void {
    if (!ctx || !master || !loop) return;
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
    gain.connect(master);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };

    ramp(gain.gain, 1, now, CROSSFADE);
    source.start(now, startOffset);
    if (voice) release(voice, now, CROSSFADE);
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

  return {
    supported,
    setLoop(samples, cycles, fileMidi) {
      if (!supported) return;
      if (loop && loop.samples === samples && loop.midi === fileMidi) return;
      loop = { samples, cycles, midi: fileMidi, buffer: ctx ? buildBuffer(ctx, samples) : null };
      if (voice) startVoice(voice.midi);
    },
    noteOn(midi) {
      if (!supported) return;
      void ensureContext().resume();
      startVoice(midi);
    },
    noteOff() {
      if (!ctx || !voice) return;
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
