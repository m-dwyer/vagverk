import type { Spectrum } from '../dsp/fft.ts';
import { synthesise } from '../dsp/fft.ts';
import { renderSpectrum } from '../dsp/render.ts';
import { createRng, mixSeed } from '../dsp/rng.ts';
import type { ParamId, Recipe, SourceKind } from './recipe.ts';
import { MACRO_DEFAULTS, makeRecipe, PARAM_IDS, PARAM_SPECS } from './recipe.ts';
import type { Style, StyleId } from './styles.ts';
import { STYLES } from './styles.ts';

export type RandomAmount = 'nudge' | 'mutate' | 'wild';

export interface RandomOptions {
  amount: RandomAmount;
  style: StyleId;
  seed: number;
  lockSource: boolean;
}

const ATTEMPTS = 12;
const MIN_DISTANCE: Record<RandomAmount, number> = { nudge: 0.01, mutate: 0.04, wild: 0.08 };
const ALWAYS_APPLIED: readonly ParamId[] = ['colour', 'ratio', 'cutoff', 'tilt'];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pickSource(style: Style, rng: () => number): SourceKind {
  return style.sources[Math.floor(rng() * style.sources.length)]!;
}

function wild(recipe: Recipe, style: Style, lockSource: boolean, seed: number, rng: () => number) {
  const source = lockSource ? recipe.source : pickSource(style, rng);
  const params: Partial<Record<ParamId, number>> = {};
  for (const id of PARAM_IDS) {
    const range = style.ranges[id];
    if (!range) continue;
    if (ALWAYS_APPLIED.includes(id) || rng() < 0.6) params[id] = lerp(range[0], range[1], rng());
  }
  return makeRecipe({ seed, midi: recipe.midi, source, params, macros: MACRO_DEFAULTS });
}

function mutate(
  recipe: Recipe,
  style: Style,
  lockSource: boolean,
  seed: number,
  rng: () => number,
) {
  const source = !lockSource && rng() < 0.25 ? pickSource(style, rng) : recipe.source;
  const params: Record<ParamId, number> = { ...recipe.params };
  for (const id of PARAM_IDS) {
    const range = style.ranges[id];
    if (!range) continue;
    if (id !== 'colour' && rng() >= 0.4) continue;
    const target = lerp(range[0], range[1], rng());
    params[id] = lerp(params[id], target, 0.3 + 0.5 * rng());
  }
  return makeRecipe({ seed, midi: recipe.midi, source, params, macros: recipe.macros });
}

function nudge(recipe: Recipe, seed: number, rng: () => number) {
  const params: Record<ParamId, number> = { ...recipe.params };
  for (const id of PARAM_IDS) {
    const spec = PARAM_SPECS[id];
    if (spec.integer) continue;
    if (id !== 'colour' && params[id] === spec.default) continue;
    params[id] += (2 * rng() - 1) * 0.06 * (spec.max - spec.min);
  }
  return makeRecipe({
    seed,
    midi: recipe.midi,
    source: recipe.source,
    params,
    macros: recipe.macros,
  });
}

function usableSpectrum(s: Spectrum): boolean {
  let total = 0;
  let low = 0;
  for (let k = 1; k < s.re.length; k++) {
    const energy = s.re[k]! * s.re[k]! + s.im[k]! * s.im[k]!;
    if (!Number.isFinite(energy)) return false;
    total += energy;
    if (k <= 12) low += energy;
  }
  if (!(total > 0) || low / total < 0.15) return false;
  const wave = synthesise(s, 2048);
  let peak = 0;
  let sum = 0;
  for (let n = 0; n < wave.length; n++) {
    const x = wave[n]!;
    if (!Number.isFinite(x)) return false;
    peak = Math.max(peak, Math.abs(x));
    sum += x * x;
  }
  return peak / Math.sqrt(sum / wave.length) <= 9;
}

function magnitudes(s: Spectrum): Float64Array {
  const out = new Float64Array(64);
  let norm = 0;
  for (let k = 1; k <= 64; k++) {
    const m = Math.hypot(s.re[k] ?? 0, s.im[k] ?? 0);
    out[k - 1] = m;
    norm += m * m;
  }
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < out.length; i++) out[i] = out[i]! / norm;
  return out;
}

function distance(a: Float64Array, b: Float64Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return Math.max(0, 1 - dot);
}

export function randomise(recipe: Recipe, options: RandomOptions): Recipe {
  const { amount, lockSource } = options;
  const style = STYLES[options.style];
  const from = magnitudes(renderSpectrum(recipe));
  let best: Recipe | null = null;
  let bestDistance = -1;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rng = createRng(mixSeed(options.seed, attempt + 10));
    const seed = mixSeed(options.seed, attempt + 100);
    const candidate =
      amount === 'wild'
        ? wild(recipe, style, lockSource, seed, rng)
        : amount === 'mutate'
          ? mutate(recipe, style, lockSource, seed, rng)
          : nudge(recipe, seed, rng);
    const spectrum = renderSpectrum(candidate);
    if (!usableSpectrum(spectrum)) continue;
    const d = distance(from, magnitudes(spectrum));
    if (d >= MIN_DISTANCE[amount]) return candidate;
    if (d > bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best ?? makeRecipe({ ...recipe, seed: mixSeed(options.seed, 100) });
}

export function isUsable(recipe: Recipe): boolean {
  return usableSpectrum(renderSpectrum(recipe));
}

export function toneDistance(a: Recipe, b: Recipe): number {
  return distance(magnitudes(renderSpectrum(a)), magnitudes(renderSpectrum(b)));
}
