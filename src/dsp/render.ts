import type { LoopPlan } from '../model/pitch.ts';
import { midiToHz, planLoop } from '../model/pitch.ts';
import type { Layer, Params, Recipe } from '../model/recipe.ts';
import { resolveParams } from '../model/recipe.ts';
import type { Spectrum } from './fft.ts';
import { analyse, synthesise } from './fft.ts';
import { mixSeed } from './rng.ts';
import type { SourceInput } from './sources.ts';
import { peakNormalise, renderSource, WORK } from './sources.ts';
import { addSub, applyPins, referenceOf, shapeSpectrum, stretchSpectrum } from './spectral.ts';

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

function combine(layer: Layer, x: number, y: number): number {
  const a = layer.level;
  switch (layer.mode) {
    case 'mix':
      return x + a * y;
    case 'ring':
      return x * (1 - a) + a * x * y;
    case 'am':
      return x * (1 + a * y);
    case 'fade':
      return x * (1 - a) + a * y;
  }
}

function baseInput(recipe: Recipe, q: Params): SourceInput {
  const { midi, seed, own } = recipe;
  return { colour: q.colour, ratio: q.ratio, hz: midiToHz(midi), seed, own };
}

function layerInput(recipe: Recipe, layer: Layer, index: number): SourceInput {
  return {
    colour: layer.colour,
    ratio: layer.ratio,
    hz: midiToHz(recipe.midi) * layer.multiple,
    seed: mixSeed(recipe.seed, 50 + index),
    own: recipe.own,
  };
}

/** Where harmonic 1 rises through zero, as a fraction of a cycle. */
function risingTurn(s: Spectrum): number {
  const re1 = s.re[1]!;
  const im1 = s.im[1]!;
  if (Math.hypot(re1, im1) < 1e-6) return 0;
  const turns = (-Math.PI / 2 - Math.atan2(im1, re1)) / (2 * Math.PI);
  return turns - Math.floor(turns);
}

/** The phase that lines a new layer's fundamental up with the base's. */
export function alignedPhase(recipe: Recipe, layer: Layer): number {
  const base = renderSource(recipe.source, baseInput(recipe, resolveParams(recipe)));
  const added = renderSource(layer.source, layerInput(recipe, layer, recipe.layers.length));
  const turns = risingTurn(analyse(added, 1)) - risingTurn(analyse(base, 1)) * layer.multiple;
  return (Math.round((turns - Math.floor(turns)) * 100) / 100) % 1;
}

function addLayers(x: Float64Array, recipe: Recipe): void {
  recipe.layers.forEach((layer, i) => {
    if (!layer.on || layer.level <= 0) return;
    const y = renderSource(layer.source, layerInput(recipe, layer, i));
    const offset = Math.round(layer.phase * WORK);
    for (let n = 0; n < WORK; n++) {
      x[n] = combine(layer, x[n]!, y[(n * layer.multiple + offset) % WORK]!);
    }
    removeMean(x);
    peakNormalise(x);
  });
}

/** Rewrites x by reading the old cycle at a new phase (0..1) for every sample. */
function remapPhase(x: Float64Array, phase: (p: number) => number): void {
  const copy = x.slice();
  for (let n = 0; n < WORK; n++) {
    const position = phase(n / WORK) * WORK;
    const index = Math.floor(position);
    const a = copy[index % WORK]!;
    const b = copy[(index + 1) % WORK]!;
    x[n] = a + (b - a) * (position - index);
  }
}

function warpPhase(x: Float64Array, q: Params): void {
  if (q.sync !== 0) {
    const s = 1 + 7 * q.sync;
    remapPhase(x, (p) => (p * s) % 1);
  }
  if (q.bend !== 0) {
    const d = 0.5 - 0.45 * q.bend;
    remapPhase(x, (p) => (p < d ? (0.5 * p) / d : 0.5 + (0.5 * (p - d)) / (1 - d)));
  }
}

function clipWave(x: Float64Array, clip: number): void {
  const t = 1 - 0.95 * clip;
  for (let i = 0; i < x.length; i++) x[i] = Math.min(t, Math.max(-t, x[i]!)) / t;
}

/** Nothing but a constant: a two-level wave can have both levels shaped onto one value. */
function isFlat(x: Float64Array): boolean {
  const copy = x.slice();
  removeMean(copy);
  return peakOf(copy) < 1e-6;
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
    const before = x.slice();
    for (let i = 0; i < x.length; i++) x[i] = x[i]! + (Math.sin(amount * x[i]!) - x[i]!) * w;
    if (isFlat(x)) x.set(before);
  }

  if (q.clip !== 0) {
    const before = x.slice();
    clipWave(x, q.clip);
    if (isFlat(x)) x.set(before);
  }

  if (q.rectify !== 0) {
    const before = x.slice();
    for (let i = 0; i < x.length; i++) {
      x[i] = x[i]! + (2 * Math.abs(x[i]!) - 1 - x[i]!) * q.rectify;
    }
    if (isFlat(x)) x.set(before);
  }
  removeMean(x);
  peakNormalise(x);
}

function crush(s: Spectrum, q: Params): Tone {
  const wave = synthesise(s, WORK);
  const peak = peakOf(wave);
  const x = peakNormalise(wave);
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
  // reference here is only the factor the crush normalisation applied.
  return { spectrum: analyse(x, MAX_HARMONICS), reference: peak < 1e-9 ? 1 : 1 / peak };
}

/** The rising zero crossing nearest the fundamental's, in samples of a WORK-long cycle. */
export function alignment(s: Spectrum): number {
  const w = synthesise(s, WORK);
  const target = risingTurn(s) * WORK;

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
  return position;
}

/** Moves the cycle so that `position` (in samples of WORK) becomes its start. */
export function rotate(s: Spectrum, position: number): void {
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

/** Rotates the spectrum so the cycle starts on a rising zero crossing near the fundamental's. */
export function align(s: Spectrum): void {
  rotate(s, alignment(s));
}

function renderWave(recipe: Recipe, q: Params): Float64Array {
  const x = renderSource(recipe.source, baseInput(recipe, q));
  addLayers(x, recipe);
  warpPhase(x, q);
  shapeWave(x, q);
  return x;
}

function scaleToPeak(s: Spectrum): void {
  const peak = peakOf(synthesise(s, WORK));
  if (peak > 1e-9) {
    for (let k = 1; k <= MAX_HARMONICS; k++) {
      s.re[k] = s.re[k]! / peak;
      s.im[k] = s.im[k]! / peak;
    }
  }
}

export interface Tone {
  spectrum: Spectrum;
  /** The magnitude shown as a full-height harmonic bar. */
  reference: number;
}

export interface RawTone extends Tone {
  /** The spectrum as it was just before the sub step. */
  natural: Spectrum;
}

/** The anchor with harmonic 1 as the sub step left it, so that a pin on it keeps that phase. */
function pinPhases(anchor: Spectrum, s: Spectrum): Spectrum {
  const phases = { re: anchor.re.slice(), im: anchor.im.slice() };
  phases.re[1] = s.re[1]!;
  phases.im[1] = s.im[1]!;
  return phases;
}

/**
 * The finished tone with its bar reference, before phase alignment. An anchor supplies the phases
 * for the sub and the pins in place of the tone's own.
 */
export function renderRaw(recipe: Recipe, anchor?: Spectrum): RawTone {
  const q = resolveParams(recipe);
  const x = renderWave(recipe, q);

  let s = stretchSpectrum(analyse(x, MAX_HARMONICS), q.stretch);
  shapeSpectrum(s, q, recipe.seed, midiToHz(recipe.midi));
  scaleToPeak(s);
  const natural = { re: s.re.slice(), im: s.im.slice() };
  if (q.sub > 0) addSub(s, q.sub, anchor);

  let reference = referenceOf(s);
  applyPins(s, recipe.pins, reference, anchor && q.sub > 0 ? pinPhases(anchor, s) : anchor);
  if (q.bits > 0 || q.rate > 0) {
    const crushed = crush(s, q);
    s = crushed.spectrum;
    reference *= crushed.reference;
  }

  return { spectrum: s, reference, natural };
}

/** The finished tone, phase-aligned, with its bar reference. */
export function renderTone(recipe: Recipe): Tone {
  const { spectrum, reference } = renderRaw(recipe);
  align(spectrum);
  return { spectrum, reference };
}

/** The finished tone, phase-aligned. */
export function renderSpectrum(recipe: Recipe): Spectrum {
  return renderTone(recipe).spectrum;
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
