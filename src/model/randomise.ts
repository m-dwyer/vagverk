import type { Spectrum } from '../dsp/fft.ts';
import { synthesise } from '../dsp/fft.ts';
import { renderSpectrum } from '../dsp/render.ts';
import { createRng, mixSeed } from '../dsp/rng.ts';
import type { Layer, LayerMode, LockId, ParamId, Recipe, SourceKind } from './recipe.ts';
import {
  MACRO_DEFAULTS,
  MAX_LAYERS,
  makeLayer,
  makeRecipe,
  NO_PINS,
  PARAM_IDS,
  PARAM_SPECS,
} from './recipe.ts';
import type { Style, StyleId } from './styles.ts';
import { STYLES } from './styles.ts';

export type RandomAmount = 'nudge' | 'mutate' | 'wild';

export interface RandomOptions {
  amount: RandomAmount;
  style: StyleId;
  seed: number;
  locks: ReadonlySet<LockId>;
}

const ATTEMPTS = 12;
const MIN_DISTANCE: Record<RandomAmount, number> = { nudge: 0.01, mutate: 0.04, wild: 0.08 };
const ALWAYS_APPLIED: readonly ParamId[] = ['colour', 'ratio', 'cutoff', 'tilt'];
const LAYER_MULTIPLES: readonly number[] = [1, 1, 2, 2, 3, 4, 5];
const VARIATION_TRIES = 3;
const VARIATION_DISTANCE = 0.01;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pickSource(style: Style, rng: () => number): SourceKind {
  return style.sources[Math.floor(rng() * style.sources.length)]!;
}

function keepLocked(
  params: Partial<Record<ParamId, number>>,
  recipe: Recipe,
  locks: ReadonlySet<LockId>,
): void {
  for (const id of PARAM_IDS) if (locks.has(id)) params[id] = recipe.params[id];
}

function newLayer(style: Style, rng: () => number): Layer {
  const source = pickSource(style, rng);
  const roll = rng();
  const mode: LayerMode = roll < 0.6 ? 'mix' : roll < 0.75 ? 'ring' : roll < 0.9 ? 'am' : 'fade';
  return makeLayer({
    source,
    mode,
    level: lerp(0.25, 0.7, rng()),
    colour: rng(),
    ratio: lerp(1, 9, rng()),
    multiple: LAYER_MULTIPLES[Math.floor(rng() * LAYER_MULTIPLES.length)]!,
    phase: rng(),
  });
}

function wildLayers(style: Style, rng: () => number): Layer[] {
  const first = rng();
  const second = rng();
  const count = first < 0.45 ? (second < 0.3 ? 2 : 1) : 0;
  return Array.from({ length: count }, () => newLayer(style, rng));
}

function mutateLayers(layers: readonly Layer[], style: Style, rng: () => number): Layer[] {
  const out = layers.map((layer) => {
    const colour = lerp(layer.colour, rng(), 0.3 + 0.3 * rng());
    const level = layer.level + (2 * rng() - 1) * 0.15;
    const multiple =
      rng() < 0.2 ? LAYER_MULTIPLES[Math.floor(rng() * LAYER_MULTIPLES.length)]! : layer.multiple;
    return makeLayer({ ...layer, colour, level, multiple });
  });
  if (rng() < 0.15 && out.length < MAX_LAYERS) out.push(newLayer(style, rng));
  return out;
}

function nudgeLayers(layers: readonly Layer[], rng: () => number): Layer[] {
  return layers.map((layer) =>
    makeLayer({
      ...layer,
      level: layer.level + (2 * rng() - 1) * 0.06,
      colour: layer.colour + (2 * rng() - 1) * 0.06,
    }),
  );
}

function wild(
  recipe: Recipe,
  style: Style,
  locks: ReadonlySet<LockId>,
  seed: number,
  rng: () => number,
) {
  const source = locks.has('source') ? recipe.source : pickSource(style, rng);
  const params: Partial<Record<ParamId, number>> = {};
  for (const id of PARAM_IDS) {
    const range = style.ranges[id];
    if (!range) continue;
    if (ALWAYS_APPLIED.includes(id) || rng() < 0.6) params[id] = lerp(range[0], range[1], rng());
  }
  keepLocked(params, recipe, locks);
  return makeRecipe({
    seed,
    midi: recipe.midi,
    source,
    params,
    macros: MACRO_DEFAULTS,
    layers: locks.has('layers') ? recipe.layers : wildLayers(style, rng),
    pins: locks.has('pins') ? recipe.pins : NO_PINS,
    own: recipe.own,
  });
}

function mutate(
  recipe: Recipe,
  style: Style,
  locks: ReadonlySet<LockId>,
  seed: number,
  rng: () => number,
) {
  const source = !locks.has('source') && rng() < 0.25 ? pickSource(style, rng) : recipe.source;
  const params: Record<ParamId, number> = { ...recipe.params };
  for (const id of PARAM_IDS) {
    const range = style.ranges[id];
    if (!range) continue;
    if (id !== 'colour' && rng() >= 0.4) continue;
    const target = lerp(range[0], range[1], rng());
    params[id] = lerp(params[id], target, 0.3 + 0.5 * rng());
  }
  keepLocked(params, recipe, locks);
  return makeRecipe({
    seed,
    midi: recipe.midi,
    source,
    params,
    macros: recipe.macros,
    layers: locks.has('layers') ? recipe.layers : mutateLayers(recipe.layers, style, rng),
    pins: recipe.pins,
    own: recipe.own,
  });
}

function nudge(recipe: Recipe, locks: ReadonlySet<LockId>, seed: number, rng: () => number) {
  const params: Record<ParamId, number> = { ...recipe.params };
  for (const id of PARAM_IDS) {
    const spec = PARAM_SPECS[id];
    if (spec.integer) continue;
    if (id !== 'colour' && params[id] === spec.default) continue;
    params[id] += (2 * rng() - 1) * 0.06 * (spec.max - spec.min);
  }
  keepLocked(params, recipe, locks);
  return makeRecipe({
    seed,
    midi: recipe.midi,
    source: recipe.source,
    params,
    macros: recipe.macros,
    layers: locks.has('layers') ? recipe.layers : nudgeLayers(recipe.layers, rng),
    pins: recipe.pins,
    own: recipe.own,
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

function magnitudes(s: Spectrum): Float64Array<ArrayBuffer> {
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
  const { amount, locks } = options;
  const style = STYLES[options.style];
  const from = magnitudes(renderSpectrum(recipe));
  let best: Recipe | null = null;
  let bestDistance = -1;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rng = createRng(mixSeed(options.seed, attempt + 10));
    const seed = mixSeed(options.seed, attempt + 100);
    const candidate =
      amount === 'wild'
        ? wild(recipe, style, locks, seed, rng)
        : amount === 'mutate'
          ? mutate(recipe, style, locks, seed, rng)
          : nudge(recipe, locks, seed, rng);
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

export function* variations(
  recipe: Recipe,
  options: RandomOptions,
  count: number,
): Generator<Recipe> {
  const earlier: Float64Array[] = [];
  for (let i = 0; i < count; i++) {
    let chosen = recipe;
    let tone = new Float64Array(0);
    for (let attempt = 0; attempt < VARIATION_TRIES; attempt++) {
      const seed = mixSeed(options.seed, 1000 + i * VARIATION_TRIES + attempt);
      chosen = randomise(recipe, { ...options, seed });
      tone = magnitudes(renderSpectrum(chosen));
      if (earlier.every((other) => distance(other, tone) >= VARIATION_DISTANCE)) break;
    }
    earlier.push(tone);
    yield chosen;
  }
}

export function isUsable(recipe: Recipe): boolean {
  return usableSpectrum(renderSpectrum(recipe));
}

export function toneDistance(a: Recipe, b: Recipe): number {
  return distance(magnitudes(renderSpectrum(a)), magnitudes(renderSpectrum(b)));
}
