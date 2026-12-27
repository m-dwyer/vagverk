import { midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import type { Shot, ShotKind } from '../model/shot.ts';
import { synthesise } from './fft.ts';
import { renderTone } from './render.ts';
import { createRng, mixSeed } from './rng.ts';

const PEAK = 10 ** (-0.3 / 20);
const FALL = Math.log(1000);
const TAU = 2 * Math.PI;
const ATTACK = 0.0003;
const RELEASE = 0.005;
const TABLE_SIZE = 2048;
const TABLE_HARMONICS = [256, 64, 16] as const;
const PERC_RATIO = 1.47;
const HAT_RATIOS = [2, 3, 4.16, 5.43, 6.79, 8.21];
const BURST = 0.011;

/** Kinds with a pitched body, and the octaves a full sweep covers. */
const SWEEP_OCTAVES: Partial<Record<ShotKind, number>> = {
  kick: 4,
  tom: 2,
  zap: 5,
  snare: 1,
  perc: 2,
};

const SINE: Float64Array = Float64Array.from({ length: TABLE_SIZE }, (_, i) =>
  Math.sin((TAU * i) / TABLE_SIZE),
);
const tableCache = new WeakMap<Recipe, Float64Array[]>();

function peakOf(x: Float64Array): number {
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]!));
  return max;
}

function soundTables(recipe: Recipe): Float64Array[] {
  const cached = tableCache.get(recipe);
  if (cached) return cached;
  const { re, im } = renderTone(recipe).spectrum;
  const waves = TABLE_HARMONICS.map((harmonics) =>
    synthesise({ re: re.slice(0, harmonics + 1), im: im.slice(0, harmonics + 1) }, TABLE_SIZE),
  );
  const scale = peakOf(waves[0]!);
  const tables = waves.map((wave) => {
    // A sound with next to nothing this low down would leave the body silent.
    if (!(peakOf(wave) > 0.05 * scale) || scale < 1e-9) return SINE;
    for (let i = 0; i < wave.length; i++) wave[i] = wave[i]! / scale;
    return wave;
  });
  tableCache.set(recipe, tables);
  return tables;
}

function read(table: Float64Array, phase: number): number {
  const position = (phase - Math.floor(phase)) * TABLE_SIZE;
  const index = Math.floor(position);
  const a = table[index % TABLE_SIZE]!;
  const b = table[(index + 1) % TABLE_SIZE]!;
  return a + (b - a) * (position - index);
}

function seconds(shot: Shot): number {
  const span = shot.kind === 'hat' || shot.kind === 'noise' ? 1.14 : 2.4;
  return 0.06 + shot.decay ** 2 * span;
}

function sweepTime(shot: Shot): number {
  return 0.008 + (1 - shot.snap) ** 2 * 0.12;
}

function addBody(
  out: Float64Array,
  shot: Shot,
  recipe: Recipe,
  sampleRate: number,
  level: number,
): void {
  const tables = shot.body === 'sound' ? soundTables(recipe) : null;
  const note = midiToHz(shot.midi);
  const octaves = shot.sweep * (SWEEP_OCTAVES[shot.kind] ?? 0);
  const limit = 0.45 * sampleRate;
  const fall = Math.exp(-1 / (sweepTime(shot) * sampleRate));
  const decay = Math.exp(-FALL / (seconds(shot) * sampleRate));
  const cutoff = Math.min(limit, Math.max(3 * note, 300 * 2 ** (6 * shot.tone)));
  const smooth = 1 - Math.exp((-TAU * cutoff) / sampleRate);
  const voice = (hz: number, phase: number): number => {
    let table = SINE;
    if (tables) {
      const index = TABLE_HARMONICS.findIndex((harmonics) => harmonics * hz < limit);
      if (index >= 0) table = tables[index]!;
    }
    return read(table, phase);
  };
  const perc = shot.kind === 'perc';
  let sweep = 1;
  let envelope = level;
  let phase = 0;
  let second = 0;
  let low = 0;
  for (let n = 0; n < out.length; n++) {
    const hz = Math.min(limit, note * 2 ** (octaves * sweep));
    let value = voice(hz, phase);
    if (perc) {
      const upper = Math.min(limit, hz * PERC_RATIO);
      value = (value + 0.6 * voice(upper, second)) / 1.6;
      second += upper / sampleRate;
    }
    phase += hz / sampleRate;
    low += smooth * (value * envelope - low);
    out[n] = out[n]! + low;
    sweep *= fall;
    envelope *= decay;
  }
}

/** A state-variable filter; the band output has unity gain at its centre. */
function createFilter(sampleRate: number, mode: 'band' | 'high') {
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let k = 1;
  let ic1 = 0;
  let ic2 = 0;
  return {
    set(hz: number, q: number): void {
      const g = Math.tan((Math.PI * Math.min(hz, 0.45 * sampleRate)) / sampleRate);
      k = 1 / q;
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    },
    run(x: number): number {
      const v3 = x - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      return mode === 'band' ? k * v1 : x - k * v1 - v2;
    },
  };
}

function noiseEnvelope(kind: ShotKind, t: number, length: number, snap: number): number {
  switch (kind) {
    case 'kick':
      return Math.exp(-t / 0.004);
    case 'snare':
      return Math.exp((-FALL * t) / (0.6 * length));
    case 'clap': {
      const tail = 3 * BURST;
      if (t < tail) return Math.exp(-(t % BURST) / (0.002 + (1 - snap) * 0.005));
      return Math.exp((-FALL * (t - tail)) / (length - tail));
    }
    default:
      return Math.exp((-FALL * t) / length);
  }
}

function noiseBand(shot: Shot): { hz: number; q: number } {
  const { kind, tone, noise } = shot;
  switch (kind) {
    case 'kick':
      return { hz: 1500 * (8000 / 1500) ** tone, q: 0.8 };
    case 'snare':
      return { hz: 1000 * 6 ** tone, q: 1 };
    case 'clap':
      return { hz: 800 * (2500 / 800) ** tone, q: 1 + 5 * (1 - noise) };
    case 'hat':
      return { hz: 3000 * 3 ** tone, q: Math.SQRT1_2 };
    case 'noise':
      return { hz: 200 * 60 ** tone, q: 0.7 + 5 * (1 - noise) };
    default:
      return { hz: 500 * 12 ** tone, q: 1 };
  }
}

function addNoise(out: Float64Array, shot: Shot, sampleRate: number, level: number): void {
  const { kind } = shot;
  const rng = createRng(mixSeed(shot.seed, 7));
  const { hz, q } = noiseBand(shot);
  const length = seconds(shot);
  const hat = kind === 'hat';
  const first = createFilter(sampleRate, hat ? 'high' : 'band');
  const second = hat ? createFilter(sampleRate, 'high') : null;
  first.set(hz, q);
  second?.set(hz, q);
  const base = 205 * 2 ** ((shot.midi - 60) / 12);
  const steps = hat ? HAT_RATIOS.map((ratio) => (ratio * base) / sampleRate) : [];
  const falling = kind === 'noise' && shot.sweep > 0;
  const gain = SWEEP_OCTAVES[kind] === undefined ? level : 2 * level;
  for (let n = 0; n < out.length; n++) {
    const t = n / sampleRate;
    if (falling && n % 32 === 0) {
      first.set(hz * 2 ** (shot.sweep * 3 * Math.exp(-t / sweepTime(shot))), q);
    }
    let x = 2 * rng() - 1;
    if (second) {
      let metal = 0;
      for (let i = 0; i < steps.length; i++) metal += (n * steps[i]!) % 1 < 0.5 ? 1 : -1;
      x = x * shot.noise + (metal / 2) * (1 - shot.noise);
    }
    let y = first.run(x);
    if (second) y = second.run(y);
    out[n] = out[n]! + y * gain * noiseEnvelope(kind, t, length, shot.snap);
  }
}

function saturate(x: Float64Array, drive: number): void {
  const peak = peakOf(x);
  const g = (1 + 20 * drive ** 2) / (peak > 1e-9 ? peak : 1);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(g * x[i]!);
}

function crushSamples(x: Float64Array, crush: number, sampleRate: number): void {
  const m = 2 ** (12 - 9 * crush - 1);
  const hold = Math.max(1, Math.round(((1 + 23 * crush) * sampleRate) / 48000));
  let held = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % hold === 0) held = Math.round(x[i]! * m) / m;
    x[i] = held;
  }
}

/** Fades both ends to zero, takes out DC without moving them, and scales to the peak. */
function finishShot(x: Float64Array, sampleRate: number): void {
  const attack = ATTACK * sampleRate;
  const release = RELEASE * sampleRate;
  const last = x.length - 1;
  const window = (i: number) => Math.min(1, i / attack, (last - i) / release);
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < x.length; i++) {
    const w = window(i);
    x[i] = x[i]! * w;
    sum += x[i]!;
    weight += w;
  }
  const offset = sum / weight;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! - offset * window(i);
  const peak = peakOf(x);
  if (peak < 1e-9) return;
  const gain = PEAK / peak;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * gain;
}

export function renderShot(shot: Shot, recipe: Recipe, sampleRate: number): Float64Array {
  const out = new Float64Array(Math.round(seconds(shot) * sampleRate));
  const pitched = SWEEP_OCTAVES[shot.kind] !== undefined;
  const mix = pitched ? shot.noise : 1;
  if (mix < 1) addBody(out, shot, recipe, sampleRate, 1 - mix);
  if (mix > 0) addNoise(out, shot, sampleRate, mix);
  saturate(out, shot.drive);
  if (shot.crush > 0) crushSamples(out, shot.crush, sampleRate);
  finishShot(out, sampleRate);
  return out;
}

/** Per column: min, max. */
export function shotPeaks(samples: Float64Array, columns: number): Float32Array {
  const peaks = new Float32Array(columns * 2);
  for (let column = 0; column < columns; column++) {
    const from = Math.floor((column * samples.length) / columns);
    const to = Math.max(from + 1, Math.floor(((column + 1) * samples.length) / columns));
    let min = Infinity;
    let max = -Infinity;
    for (let i = from; i < to && i < samples.length; i++) {
      min = Math.min(min, samples[i]!);
      max = Math.max(max, samples[i]!);
    }
    if (min <= max) peaks.set([min, max], column * 2);
  }
  return peaks;
}
