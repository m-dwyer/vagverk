import { crushCurve, driveCurve, folderCurve, reverbTail } from './fx-curves.ts';

export type FxEffect =
  | 'none'
  | 'drive'
  | 'folder'
  | 'crush'
  | 'comb'
  | 'bank'
  | 'phaser'
  | 'chorus'
  | 'delay'
  | 'reverb';

export interface FxSettings {
  on: boolean;
  cutoff: number; // 0..1
  reso: number; // 0..1
  effect: FxEffect;
  amount: number; // 0..1
}

export interface Fx {
  input: AudioNode;
  output: AudioNode;
  set(s: FxSettings): void;
}

interface Module {
  entry: GainNode;
  exit: GainNode;
  update(amount: number): void;
  attached: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const FADE = 0.02;
const GLIDE = 0.02;
/** Extra time before disconnecting, so the gain has surely closed. */
const MARGIN = 0.03;
const BANDS = [90, 121.9, 224.8, 418, 777.4, 1445.8, 2688.6, 4000];
/** Level compensation in dB at full amount, from loudness measured in the browser. */
const TRIM_DB: Partial<Record<FxEffect, number>> = {
  drive: -9.3,
  folder: -4.7,
  comb: 7.8,
  bank: 9.3,
};
const THRESHOLD = -1;
const RATIO = 20;
// The compressor adds makeup gain of its own: 0.6 of what it would take off a full-scale signal.
const UNDO_MAKEUP = 10 ** ((0.6 * THRESHOLD * (1 - 1 / RATIO)) / 20);

export function createFx(ctx: AudioContext): Fx {
  const glide = (param: AudioParam, value: number) =>
    param.setTargetAtTime(value, ctx.currentTime, GLIDE);

  function fade(param: AudioParam, target: number): void {
    const now = ctx.currentTime;
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
    param.linearRampToValueAtTime(target, now + FADE);
  }

  const gainOf = (value: number) => new GainNode(ctx, { gain: value });
  const monoMix = () => new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });

  function lfo(hz: number, depth: number, target: AudioParam): void {
    const oscillator = new OscillatorNode(ctx, { frequency: hz });
    const level = gainOf(depth);
    oscillator.connect(level).connect(target);
    oscillator.start();
  }

  function shaper(curve: (amount: number) => Float32Array<ArrayBuffer>, over: OverSampleType) {
    return (entry: GainNode, exit: GainNode) => {
      const node = new WaveShaperNode(ctx, { oversample: over });
      entry.connect(node).connect(exit);
      return (amount: number) => {
        node.curve = curve(amount);
      };
    };
  }

  type Build = (entry: GainNode, exit: GainNode) => (amount: number) => void;

  const builders: Record<FxEffect, Build> = {
    none(entry, exit) {
      entry.connect(exit);
      return () => {};
    },
    drive: shaper(driveCurve, '4x'),
    folder: shaper(folderCurve, '4x'),
    crush: shaper(crushCurve, 'none'),
    comb(entry, exit) {
      const sum = gainOf(1);
      const delay = new DelayNode(ctx, { delayTime: 1 / 220 });
      const feedback = gainOf(0);
      const level = gainOf(1);
      entry.connect(sum).connect(delay).connect(feedback).connect(sum);
      sum.connect(level).connect(exit);
      return (amount) => {
        glide(feedback.gain, 0.9 * amount);
        glide(level.gain, 1 - 0.6 * amount);
      };
    },
    bank(entry, exit) {
      const dry = gainOf(1);
      const wet = gainOf(0);
      entry.connect(dry).connect(exit);
      for (const frequency of BANDS) {
        const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 8 });
        entry.connect(band).connect(wet);
      }
      wet.connect(exit);
      return (amount) => {
        glide(dry.gain, 1 - amount);
        glide(wet.gain, amount);
      };
    },
    phaser(entry, exit) {
      const dry = gainOf(1);
      const wet = gainOf(0);
      let last: AudioNode = entry;
      for (let i = 0; i < 4; i++) {
        const pass = new BiquadFilterNode(ctx, { type: 'allpass', frequency: 900, Q: 0.7 });
        lfo(0.4, 700, pass.frequency);
        last.connect(pass);
        last = pass;
      }
      last.connect(wet).connect(exit);
      entry.connect(dry).connect(exit);
      return (amount) => {
        glide(dry.gain, 1 - 0.5 * amount);
        glide(wet.gain, 0.5 * amount);
      };
    },
    chorus(entry, exit) {
      const dry = gainOf(1);
      const wet = gainOf(0);
      const mono = monoMix();
      entry.connect(dry).connect(exit);
      entry.connect(mono);
      for (const [time, hz, pan] of [
        [0.015, 0.7, -0.8],
        [0.022, 0.9, 0.8],
      ] as const) {
        const delay = new DelayNode(ctx, { delayTime: time });
        lfo(hz, 0.003, delay.delayTime);
        mono.connect(delay).connect(new StereoPannerNode(ctx, { pan })).connect(wet);
      }
      wet.connect(exit);
      return (amount) => {
        glide(dry.gain, 1 - 0.4 * amount);
        glide(wet.gain, 0.6 * amount);
      };
    },
    delay(entry, exit) {
      const mono = monoMix();
      const left = new DelayNode(ctx, { delayTime: 0.375 });
      const right = new DelayNode(ctx, { delayTime: 0.375 });
      const feedback = gainOf(0);
      const wet = gainOf(0);
      entry.connect(exit);
      entry.connect(mono).connect(left).connect(right).connect(feedback).connect(left);
      left.connect(new StereoPannerNode(ctx, { pan: -1 })).connect(wet);
      right.connect(new StereoPannerNode(ctx, { pan: 1 })).connect(wet);
      wet.connect(exit);
      return (amount) => {
        glide(feedback.gain, 0.2 + 0.4 * amount);
        glide(wet.gain, 0.7 * amount);
      };
    },
    reverb(entry, exit) {
      const tail = reverbTail(ctx.sampleRate);
      const buffer = ctx.createBuffer(2, tail[0].length, ctx.sampleRate);
      tail.forEach((channel, i) => {
        buffer.getChannelData(i).set(channel);
      });
      const dry = gainOf(1);
      const wet = gainOf(0);
      entry.connect(dry).connect(exit);
      entry.connect(new ConvolverNode(ctx, { buffer })).connect(wet).connect(exit);
      return (amount) => {
        glide(dry.gain, 1 - 0.3 * amount);
        glide(wet.gain, amount);
      };
    },
  };

  const input = gainOf(1);
  const output = gainOf(1);
  const dry = gainOf(1);
  const wetIn = gainOf(1);
  const filters = [
    new BiquadFilterNode(ctx, { type: 'lowpass' }),
    new BiquadFilterNode(ctx, { type: 'lowpass', Q: -3 }),
  ] as const;
  const afterFilters = gainOf(1);
  const limiter = new DynamicsCompressorNode(ctx, {
    threshold: THRESHOLD,
    knee: 0,
    ratio: RATIO,
    attack: 0.003,
    release: 0.1,
  });
  const wetOut = gainOf(0);
  input.connect(dry).connect(output);
  filters[0].connect(filters[1]).connect(afterFilters);
  limiter.connect(gainOf(UNDO_MAKEUP)).connect(wetOut);

  /** A place in the chain where one module at a time is connected, apart from during a fade. */
  function slot(source: AudioNode, destination: AudioNode) {
    const modules = new Map<FxEffect, Module>();
    let active: Module | null = null;

    function detach(module: Module): void {
      source.disconnect(module.entry);
      module.exit.disconnect(destination);
      module.attached = false;
    }

    return (effect: FxEffect, amount: number) => {
      let next = modules.get(effect);
      if (!next) {
        const entry = gainOf(1);
        const exit = gainOf(0);
        const trim = gainOf(1);
        const build = builders[effect](entry, trim);
        trim.connect(exit);
        const update = (value: number) => {
          build(value);
          glide(trim.gain, 10 ** (((TRIM_DB[effect] ?? 0) * value) / 20));
        };
        next = { entry, exit, update, attached: false, timer: undefined };
        modules.set(effect, next);
      }
      next.update(amount);
      if (next === active) return;
      const old = active;
      if (old) {
        fade(old.exit.gain, 0);
        old.timer = setTimeout(() => detach(old), (FADE + MARGIN) * 1000);
      }
      clearTimeout(next.timer);
      if (!next.attached) {
        source.connect(next.entry);
        next.exit.connect(destination);
        next.attached = true;
      }
      fade(next.exit.gain, 1);
      active = next;
    };
  }

  const insert = slot(wetIn, filters[0]);
  const send = slot(afterFilters, limiter);

  let on = false;
  let connected = false;
  let offTimer: ReturnType<typeof setTimeout> | undefined;

  return {
    input,
    output,
    set(s) {
      if (s.on) {
        const frequency = 40 * 2 ** (9 * s.cutoff);
        for (const filter of filters) glide(filter.frequency, frequency);
        glide(filters[0].Q, 18 * s.reso);
        const after = s.effect === 'delay' || s.effect === 'reverb';
        insert(after ? 'none' : s.effect, s.amount);
        send(after ? s.effect : 'none', s.amount);
      }
      if (s.on === on) return;
      on = s.on;
      clearTimeout(offTimer);
      if (on && !connected) {
        input.connect(wetIn);
        wetOut.connect(output);
        connected = true;
      }
      fade(dry.gain, on ? 0 : 1);
      fade(wetOut.gain, on ? 1 : 0);
      if (!on) {
        offTimer = setTimeout(
          () => {
            input.disconnect(wetIn);
            wetOut.disconnect(output);
            connected = false;
          },
          (FADE + MARGIN) * 1000,
        );
      }
    },
  };
}
