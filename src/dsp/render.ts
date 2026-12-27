import type { LoopPlan } from '../model/pitch.ts';
import { midiToHz, planLoop } from '../model/pitch.ts';
import type { Params, Recipe } from '../model/recipe.ts';
import { resolveParams } from '../model/recipe.ts';
import type { Spectrum } from './fft.ts';
import { analyse, synthesise } from './fft.ts';
import { createRng, mixSeed } from './rng.ts';
import { peakNormalise, renderSource, WORK } from './sources.ts';

export const MAX_HARMONICS = 1536;
export type LevelMode = 'matched' | 'peak';

const PEAK = 10 ** (-0.3 / 20);
const MATCHED_RMS = 10 ** (-9 / 20);

function peakOf(x: Float64Array): number {
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]!));
  return max;
}

function rmsOf(x: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i]! * x[i]!;
  return Math.sqrt(sum / x.length);
}

function removeMean(x: Float64Array): void {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i]!;
  const mean = sum / x.length;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! - mean;
}

function shapeWave(x: Float64Array, q: Params): void {
  if (q.drive !== 0 || q.asym !== 0) {
    const g = 1 + 24 * q.drive ** 2;
    const bias = 0.6 * q.asym;
    const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = Math.tanh(g * (x[i]! + bias));
    removeMean(y);
    peakNormalise(y);
    const w = Math.min(1, 10 * Math.max(q.drive, Math.abs(q.asym)));
    for (let i = 0; i < x.length; i++) x[i] = x[i]! + (y[i]! - x[i]!) * w;
  }

  if (q.fold !== 0) {
    const amount = (Math.PI / 2) * (1 + 6 * q.fold);
    const w = Math.min(1, 10 * q.fold);
    for (let i = 0; i < x.length; i++) x[i] = x[i]! + (Math.sin(amount * x[i]!) - x[i]!) * w;
  }

  if (q.rectify !== 0) {
    for (let i = 0; i < x.length; i++) {
      x[i] = x[i]! + (2 * Math.abs(x[i]!) - 1 - x[i]!) * q.rectify;
    }
  }
  removeMean(x);
  peakNormalise(x);
}

function shapeSpectrum(s: Spectrum, q: Params, seed: number): void {
  const rng = createRng(mixSeed(seed, 3));
  const fc = 2 ** (10 * q.cutoff);
  for (let k = 1; k <= MAX_HARMONICS; k++) {
    let gain = k ** (1.2 * q.tilt);
    if (q.oddEven > 0 && k % 2 === 0) gain *= 1 - q.oddEven;
    if (q.oddEven < 0 && k % 2 === 1 && k > 1) gain *= 1 + q.oddEven;
    gain *= 1 - q.comb * (0.5 - 0.5 * Math.cos((2 * Math.PI * (k - 1)) / q.combSpacing));
    if (q.cutoff < 0.999) {
      gain *= 1 / Math.sqrt(1 + (k / fc) ** 8);
      gain *= 1 + 6 * q.reso * Math.exp(-(Math.log2(k / fc) ** 2) / 0.06);
    }
    let re = s.re[k]! * gain;
    let im = s.im[k]! * gain;
    if (q.scatter > 0 && k >= 2) {
      const angle = q.scatter * Math.PI * (2 * rng() - 1);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      [re, im] = [re * cos - im * sin, re * sin + im * cos];
    }
    s.re[k] = re;
    s.im[k] = im;
  }
}

function addSub(s: Spectrum, sub: number): void {
  const re = s.re[1]!;
  const im = s.im[1]!;
  const magnitude = Math.hypot(re, im);
  if (magnitude < 1e-6) {
    s.re[1] = 0;
    s.im[1] = -sub;
  } else {
    const gain = (magnitude + sub) / magnitude;
    s.re[1] = re * gain;
    s.im[1] = im * gain;
  }
}

function crush(s: Spectrum, q: Params): Spectrum {
  const x = peakNormalise(synthesise(s, WORK));
  if (q.rate > 0) {
    const steps = Math.round(2 ** (10 - 7 * q.rate));
    const source = x.slice();
    for (let n = 0; n < WORK; n++) {
      x[n] = source[Math.floor((Math.floor((n * steps) / WORK) * WORK) / steps)]!;
    }
  }
  if (q.bits > 0) {
    const m = 2 ** (12 - 10 * q.bits - 1);
    for (let n = 0; n < WORK; n++) x[n] = Math.round(x[n]! * m) / m;
  }
  return analyse(x, MAX_HARMONICS);
}

/** Rotates the spectrum so the cycle starts on a rising zero crossing near the fundamental's. */
function align(s: Spectrum): void {
  const w = synthesise(s, WORK);
  const re1 = s.re[1]!;
  const im1 = s.im[1]!;
  let target = 0;
  if (Math.hypot(re1, im1) >= 1e-6) {
    const turns = (-Math.PI / 2 - Math.atan2(im1, re1)) / (2 * Math.PI);
    target = (turns - Math.floor(turns)) * WORK;
  }

  let position = 0;
  let best = Infinity;
  for (let n = 0; n < WORK; n++) {
    const a = w[n]!;
    const b = w[(n + 1) % WORK]!;
    if (a <= 0 && b > 0) {
      const crossing = n - a / (b - a);
      const apart = Math.abs(crossing - target) % WORK;
      const distance = Math.min(apart, WORK - apart);
      if (distance < best) {
        best = distance;
        position = crossing;
      }
    }
  }

  for (let k = 1; k <= MAX_HARMONICS; k++) {
    const angle = (2 * Math.PI * k * position) / WORK;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const re = s.re[k]!;
    const im = s.im[k]!;
    s.re[k] = re * cos - im * sin;
    s.im[k] = re * sin + im * cos;
  }
}

/** The finished tone, phase-aligned. */
export function renderSpectrum(recipe: Recipe): Spectrum {
  const q = resolveParams(recipe);
  const x = renderSource(recipe.source, {
    colour: q.colour,
    ratio: q.ratio,
    hz: midiToHz(recipe.midi),
    seed: recipe.seed,
  });
  shapeWave(x, q);

  let s = analyse(x, MAX_HARMONICS);
  shapeSpectrum(s, q, recipe.seed);

  const peak = peakOf(synthesise(s, WORK));
  if (peak > 1e-9) {
    for (let k = 1; k <= MAX_HARMONICS; k++) {
      s.re[k] = s.re[k]! / peak;
      s.im[k] = s.im[k]! / peak;
    }
  }
  if (q.sub > 0) addSub(s, q.sub);
  if (q.bits > 0 || q.rate > 0) s = crush(s, q);

  align(s);
  return s;
}

export interface RenderedLoop {
  samples: Float64Array;
  plan: LoopPlan;
  peak: number;
  rms: number;
}

export function renderLoop(
  recipe: Recipe,
  sampleRate: number,
  level: LevelMode = 'matched',
  spectrum?: Spectrum,
): RenderedLoop {
  const plan = planLoop(recipe.midi, sampleRate);
  const tone = spectrum ?? renderSpectrum(recipe);
  const samples = finish(synthesise(tone, plan.length, plan.cycles), level);
  return { samples, plan, peak: peakOf(samples), rms: rmsOf(samples) };
}

export function finish(samples: Float64Array, level: LevelMode): Float64Array {
  const out = samples.slice();
  removeMean(out);
  const peak = peakOf(out);
  if (peak < 1e-9) return new Float64Array(out.length);
  let gain = PEAK / peak;
  if (level === 'matched') gain = Math.min(gain, MATCHED_RMS / rmsOf(out));
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * gain;
  return out;
}
