import type { Layer, Pins, Recipe } from '../model/recipe.ts';
import { MACRO_IDS, makeRecipe, PARAM_IDS } from '../model/recipe.ts';
import type { Table } from '../model/table.ts';
import { morphPosition } from '../model/table.ts';
import type { Spectrum } from './fft.ts';
import { synthesise } from './fft.ts';
import type { LevelMode, Tone } from './render.ts';
import { align, alignment, finish, renderRaw, renderTone, rotate } from './render.ts';
import { peakNormalise } from './sources.ts';

export const MIP_SIZE = 2048;
export const MIP_LEVELS = 3;
export const SHAPE_POINTS = 256;
export const BAR_COUNT = 48;

const MIP_TOP_HZ = 23000;
const MIP_MAX_HARMONICS = 1000;

// Weighted this way so that p = 1 gives b exactly.
const lerp = (a: number, b: number, p: number): number => (1 - p) * a + p * b;

function sameDiscrete(a: Recipe, b: Recipe): boolean {
  const layersMatch = (layer: Layer, i: number) => {
    const other = b.layers[i]!;
    return (
      layer.on === other.on &&
      layer.source === other.source &&
      layer.mode === other.mode &&
      layer.ratio === other.ratio &&
      layer.multiple === other.multiple
    );
  };
  return (
    a.source === b.source &&
    a.own === b.own &&
    a.seed === b.seed &&
    a.params.ratio === b.params.ratio &&
    a.params.combSpacing === b.params.combSpacing &&
    a.params.stretch === b.params.stretch &&
    a.layers.length === b.layers.length &&
    a.layers.every(layersMatch) &&
    a.pins.every((pin, i) => (pin === null) === (b.pins[i] === null))
  );
}

/** The params and macros at p between two recipes, with everything else taken from `parts`. */
function mixture(
  a: Recipe,
  b: Recipe,
  p: number,
  parts: Recipe,
  layers: readonly Layer[],
  pins: Pins,
): Recipe {
  const params = Object.fromEntries(
    PARAM_IDS.map((id) => [id, lerp(a.params[id], b.params[id], p)]),
  );
  params.ratio = parts.params.ratio;
  params.combSpacing = parts.params.combSpacing;
  params.stretch = parts.params.stretch;
  const macros = Object.fromEntries(
    MACRO_IDS.map((id) => [id, lerp(a.macros[id], b.macros[id], p)]),
  );
  return makeRecipe({
    seed: parts.seed,
    midi: a.midi,
    source: parts.source,
    params,
    macros,
    layers,
    pins,
    own: parts.own,
  });
}

/** One recipe between two that have the same discrete parts. */
function between(a: Recipe, b: Recipe, p: number): Recipe {
  const layers = a.layers.map((layer, i) => {
    const other = b.layers[i]!;
    return {
      ...layer,
      level: lerp(layer.level, other.level, p),
      colour: lerp(layer.colour, other.colour, p),
      phase: lerp(layer.phase, other.phase, p),
    };
  });
  const pins = a.pins.map((pin, i) => {
    const other = b.pins[i] ?? null;
    return pin === null || other === null ? null : lerp(pin, other, p);
  });
  return mixture(a, b, p, a, layers, pins);
}

function unitScale({ re, im }: Spectrum): number {
  let sum = 0;
  for (let k = 1; k < re.length; k++) sum += re[k]! ** 2 + im[k]! ** 2;
  const rms = Math.sqrt(sum / 2);
  return rms < 1e-12 ? 1 : 1 / rms;
}

/** A straight mix of the two waveforms at equal loudness. */
function crossfade(x: Tone, y: Tone, p: number): Tone {
  const scaleX = unitScale(x.spectrum);
  const scaleY = unitScale(y.spectrum);
  const mix = (a: Float64Array, b: Float64Array) =>
    a.map((value, k) => lerp(value * scaleX, b[k]! * scaleY, p));
  return {
    spectrum: {
      re: mix(x.spectrum.re, y.spectrum.re),
      im: mix(x.spectrum.im, y.spectrum.im),
    },
    reference: lerp(x.reference * scaleX, y.reference * scaleY, p),
  };
}

/** Blends magnitudes and the shorter way round between phases. */
function blend(x: Tone, y: Tone, p: number): Tone {
  const scaleX = unitScale(x.spectrum);
  const scaleY = unitScale(y.spectrum);
  const length = x.spectrum.re.length;
  const re = new Float64Array(length);
  const im = new Float64Array(length);
  for (let k = 1; k < length; k++) {
    const xr = x.spectrum.re[k]!;
    const xi = x.spectrum.im[k]!;
    const yr = y.spectrum.re[k]!;
    const yi = y.spectrum.im[k]!;
    const magX = Math.hypot(xr, xi) * scaleX;
    const magY = Math.hypot(yr, yi) * scaleY;
    const phaseX = Math.atan2(xi, xr);
    const phaseY = Math.atan2(yi, yr);
    let phase: number;
    if (magX < 1e-9) phase = phaseY;
    else if (magY < 1e-9) phase = phaseX;
    else {
      let turn = phaseY - phaseX;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      else if (turn <= -Math.PI) turn += 2 * Math.PI;
      phase = phaseX + p * turn;
    }
    const magnitude = lerp(magX, magY, p);
    re[k] = magnitude * Math.cos(phase);
    im[k] = magnitude * Math.sin(phase);
  }
  return { spectrum: { re, im }, reference: lerp(x.reference * scaleX, y.reference * scaleY, p) };
}

function rotated({ spectrum, reference }: Tone, position: number): Tone {
  rotate(spectrum, position);
  return { spectrum, reference };
}

/** Negates the tone in place if it is upside down against the one before it. */
function upright(tone: Tone, before: Spectrum | undefined): Tone {
  if (!before) return tone;
  const { re, im } = tone.spectrum;
  let sum = 0;
  for (let k = 1; k < re.length; k++) sum += re[k]! * before.re[k]! + im[k]! * before.im[k]!;
  if (sum < 0) {
    for (let k = 1; k < re.length; k++) {
      re[k] = -re[k]!;
      im[k] = -im[k]!;
    }
  }
  return tone;
}

// The rotation is fixed for the whole sweep: aligning each wave on its own lets neighbours jump
// to different zero crossings, and they then cancel when a device glides between them.
function sweeper(a: Recipe, b: Recipe): (p: number) => Tone {
  if (sameDiscrete(a, b)) {
    const first = renderRaw(a);
    const shift = alignment(first.spectrum);
    return (p) => rotated(renderRaw(between(a, b, p), first.natural), shift);
  }
  const startRecipe = (p: number) => mixture(a, b, p, a, a.layers, a.pins);
  const endRecipe = (p: number) => mixture(a, b, p, b, b.layers, b.pins);
  const first = renderRaw(startRecipe(0));
  const last = renderRaw(endRecipe(1));
  const startShift = alignment(first.spectrum);
  const endShift = alignment(last.spectrum);
  let startBefore = rotated(first, startShift).spectrum;
  let endBefore: Spectrum | undefined;
  // Each family follows on from its own previous call, so p must not go backwards.
  return (p) => {
    const x = rotated(renderRaw(startRecipe(p), first.natural), startShift);
    const y = rotated(renderRaw(endRecipe(p), last.natural), endShift);
    startBefore = upright(x, startBefore).spectrum;
    endBefore = upright(y, endBefore).spectrum;
    return crossfade(x, y, p);
  };
}

/** One tone per wave, from the start sound towards the end sound. */
export function* renderWaves(
  recipe: Recipe,
  end: Recipe,
  table: Table,
  count: number = table.waves,
): Generator<Tone> {
  const cache = new Map<number, Tone>();
  let ends: readonly [Tone, Tone] | undefined;
  let swept: ((p: number) => Tone) | undefined;
  const at = (p: number): Tone => {
    if (p === 0) return renderTone(recipe);
    if (table.morph === 'sweep') {
      swept ??= sweeper(recipe, end);
      return swept(p);
    }
    ends ??= [renderTone(recipe), renderTone(end)];
    return blend(ends[0], ends[1], p);
  };
  let before: Spectrum | undefined;
  // New positions only ever turn up in ascending order of p (a return path retraces them), so
  // rendering on demand gives the same polarities as rendering them sorted.
  for (let i = 0; i < count; i++) {
    const p = morphPosition(i, count, table);
    const key = Math.round(p * 1e6);
    let tone = cache.get(key);
    if (!tone) {
      tone = upright(at(p), before);
      before = tone.spectrum;
      cache.set(key, tone);
    }
    yield tone;
  }
}

/** A copy of the spectrum starting on its own rising zero crossing. */
function ownStart({ re, im }: Spectrum): Spectrum {
  const copy = { re: re.slice(), im: im.slice() };
  align(copy);
  return copy;
}

/** The waves joined end to end. `alignEach` suits a device that plays each wave from its start. */
export function layOut(
  tones: readonly Tone[],
  length: number,
  cycles: number,
  level: LevelMode,
  alignEach = false,
): Float64Array {
  const out = new Float64Array(tones.length * length);
  tones.forEach((tone, i) => {
    const spectrum = alignEach ? ownStart(tone.spectrum) : tone.spectrum;
    out.set(finish(synthesise(spectrum, length, cycles), 'matched'), i * length);
  });
  return level === 'peak' ? finish(out, 'peak') : out;
}

export interface TableData {
  count: number;
  mips: Float32Array;
  shapes: Float32Array;
  bars: Float32Array;
}

function bandLimit({ re, im }: Spectrum, harmonics: number): Spectrum {
  return { re: re.subarray(0, harmonics + 1), im: im.subarray(0, harmonics + 1) };
}

function peakOf(x: Float64Array): number {
  return x.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
}

function writeMips(mips: Float32Array, offset: number, spectrum: Spectrum, hz: number): void {
  let gain = 0;
  for (let level = 0; level < MIP_LEVELS; level++) {
    const limit = Math.min(MIP_MAX_HARMONICS, Math.floor(MIP_TOP_HZ / (hz * 2 ** level)));
    const wave = synthesise(bandLimit(spectrum, limit), MIP_SIZE);
    if (level === 0) {
      const peak = peakOf(wave);
      if (peak > 0) gain = peakOf(finish(wave, 'matched')) / peak;
    }
    for (let n = 0; n < MIP_SIZE; n++) mips[offset + level * MIP_SIZE + n] = wave[n]! * gain;
  }
}

/** What the player and the display need for a table played at `hz`. */
export function tableData(tones: readonly Tone[], hz: number, alignEach = false): TableData {
  const count = tones.length;
  const mips = new Float32Array(count * MIP_LEVELS * MIP_SIZE);
  const shapes = new Float32Array(count * SHAPE_POINTS);
  const bars = new Float32Array(count * BAR_COUNT);
  tones.forEach((tone, i) => {
    const { reference } = tone;
    const spectrum = alignEach ? ownStart(tone.spectrum) : tone.spectrum;
    writeMips(mips, i * MIP_LEVELS * MIP_SIZE, spectrum, hz);
    shapes.set(peakNormalise(synthesise(spectrum, SHAPE_POINTS)), i * SHAPE_POINTS);
    for (let k = 1; k <= BAR_COUNT; k++) {
      const magnitude = Math.hypot(spectrum.re[k]!, spectrum.im[k]!);
      bars[i * BAR_COUNT + k - 1] = Math.min(1, magnitude / reference);
    }
  });
  return { count, mips, shapes, bars };
}
