import type { SourceKind } from '../model/recipe.ts';
import { CYCLE_POINTS, decodeCycles } from './cycles.ts';
import type { Spectrum } from './fft.ts';
import { analyse, synthesise } from './fft.ts';
import { createRng, mixSeed } from './rng.ts';

// Every harmonic lands on an exact bin, so aliasing at this size only shifts levels at the very
// top; it never adds off-pitch tones.
export const WORK = 8192;

export interface SourceInput {
  colour: number;
  ratio: number;
  hz: number;
  seed: number;
  own?: string | null;
}

const ORGAN_HARMONICS = [1, 2, 3, 4, 6, 8, 10, 12, 16];

// Formants in Hz, in the order A, E, I, O, U.
const VOWELS = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
  [570, 840, 2410],
  [300, 870, 2240],
];
const FORMANT_GAINS = [1, 0.6, 0.35];
const FORMANT_WIDTHS = [90, 120, 170];

const METAL_RATIOS = [1, 2.76, 5.4, 8.93, 13.34, 18.64, 24.81, 31.87];

const CHIP_STEPS = 32;

const TAU = 2 * Math.PI;

const frac = (x: number): number => x - Math.floor(x);

export function peakNormalise(x: Float64Array): Float64Array {
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]!));
  if (max < 1e-9) return x;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! / max;
  return x;
}

function sample(shape: (p: number) => number): Float64Array {
  const out = new Float64Array(WORK);
  for (let n = 0; n < WORK; n++) out[n] = shape(n / WORK);
  return out;
}

function emptySpectrum(harmonics: number): Spectrum {
  return { re: new Float64Array(harmonics + 1), im: new Float64Array(harmonics + 1) };
}

function organ(c: number): Float64Array {
  const spec = emptySpectrum(16);
  ORGAN_HARMONICS.forEach((h, j) => {
    const weight = Math.exp(-((j / 8 - c) ** 2) / 0.08) + (j === 0 ? 0.6 : 0);
    spec.im[h] = -weight;
  });
  return synthesise(spec, WORK);
}

function vowel(c: number, hz: number): Float64Array {
  const position = 4 * c;
  const index = Math.min(3, Math.floor(position));
  const t = position - index;
  const from = VOWELS[index]!;
  const to = VOWELS[index + 1]!;
  const formants = from.map((f, i) => f + (to[i]! - f) * t);
  const spec = emptySpectrum(256);
  for (let k = 1; k <= 256; k++) {
    const f = k * hz;
    let sum = 0.08 * Math.exp(-f / 1500);
    formants.forEach((centre, i) => {
      sum += FORMANT_GAINS[i]! * Math.exp(-(((f - centre) / FORMANT_WIDTHS[i]!) ** 2));
    });
    const amp = k ** -0.5 * sum + (k === 1 ? 0.25 : 0);
    spec.im[k] = -amp;
  }
  return synthesise(spec, WORK);
}

function metal(c: number, r: number): Float64Array {
  const spec = emptySpectrum(1024);
  METAL_RATIOS.forEach((ratio, j) => {
    const h = Math.max(1, Math.round(ratio * r));
    if (h > 1024) return;
    spec.im[h] = spec.im[h]! - Math.exp(-j * (1.2 - c));
  });
  spec.im[1] = spec.im[1]! - 0.5;
  return synthesise(spec, WORK);
}

function noise(c: number, seed: number): Float64Array {
  const rng = createRng(mixSeed(seed, 1));
  const spec = emptySpectrum(512);
  for (let k = 1; k <= 512; k++) {
    const amp = (0.25 + 0.75 * rng()) * k ** -(1.5 - 1.3 * c);
    const phase = TAU * rng();
    spec.re[k] = amp * Math.sin(phase);
    spec.im[k] = -amp * Math.cos(phase);
  }
  return synthesise(spec, WORK);
}

function chip(c: number, seed: number): Float64Array {
  const rng = createRng(mixSeed(seed, 2));
  const steps = new Float64Array(CHIP_STEPS);
  for (let i = 0; i < CHIP_STEPS; i++) {
    const base = 1 - Math.abs((2 * (i + 0.5)) / CHIP_STEPS - 1) * 2;
    const random = 2 * rng() - 1;
    const v = base + (random - base) * c;
    steps[i] = (Math.round(((v + 1) / 2) * 15) / 15) * 2 - 1;
  }
  return sample((p) => steps[Math.floor(p * CHIP_STEPS)]!);
}

/** One cycle: two copies apart, like the saw. Several: colour runs from the first to the last. */
function own(c: number, text: string | null): Float64Array {
  const cycles = text === null ? null : decodeCycles(text);
  if (!cycles) return sample((p) => Math.sin(TAU * p));
  const { count, data } = cycles;
  const upsample = (i: number) => {
    const cycle = data.subarray(i * CYCLE_POINTS, (i + 1) * CYCLE_POINTS);
    return synthesise(analyse(cycle, CYCLE_POINTS / 2 - 1), WORK);
  };
  if (count === 1) {
    const wave = upsample(0);
    const at = (p: number) => {
      const position = p * WORK;
      const index = Math.floor(position);
      const a = wave[index % WORK]!;
      return a + (wave[(index + 1) % WORK]! - a) * (position - index);
    };
    return sample((p) => (at(p) + at(frac(p + 0.45 * c))) / 2);
  }
  const position = c * (count - 1);
  const index = Math.min(count - 2, Math.floor(position));
  const t = position - index;
  const from = upsample(index);
  const to = upsample(index + 1);
  return from.map((v, n) => (1 - t) * v + t * to[n]!);
}

function rawSource(kind: SourceKind, input: SourceInput): Float64Array {
  const { colour: c, ratio: r, hz, seed } = input;
  switch (kind) {
    case 'sine':
      return sample((p) => Math.sin(TAU * p + 1.5 * c * Math.sin(TAU * p)));
    case 'triangle': {
      const d = 0.5 + 0.49 * c;
      return sample((p) => 2 * (p < d ? p / d : (1 - p) / (1 - d)) - 1);
    }
    case 'saw':
      return sample((p) => (2 * p - 1 + (2 * frac(p + 0.45 * c) - 1)) / 2);
    case 'pulse': {
      const w = 0.5 - 0.47 * c;
      return sample((p) => (p < w ? 1 : -1));
    }
    case 'organ':
      return organ(c);
    case 'fm':
      return sample((p) => Math.sin(TAU * p + 8 * c * Math.sin(TAU * r * p)));
    case 'sync':
      return sample((p) => 2 * frac(p * (1 + 7 * c)) - 1);
    case 'resonant':
      return sample((p) => (1 - p) * Math.sin(TAU * (1 + 15 * c) * p));
    case 'vowel':
      return vowel(c, hz);
    case 'metal':
      return metal(c, r);
    case 'noise':
      return noise(c, seed);
    case 'chip':
      return chip(c, seed);
    case 'own':
      return own(c, input.own ?? null);
  }
}

/** One cycle of WORK samples, peak-normalised to 1. */
export function renderSource(kind: SourceKind, input: SourceInput): Float64Array {
  return peakNormalise(rawSource(kind, input));
}
