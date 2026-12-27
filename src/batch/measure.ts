import type { Spectrum } from '../dsp/fft.ts';
import { fft, synthesise } from '../dsp/fft.ts';
import { renderTone } from '../dsp/render.ts';
import { renderShot } from '../dsp/shot.ts';
import { renderLong } from '../dsp/stack.ts';
import { midiToHz, planLoop } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { MACRO_IDS, makeRecipe, PARAM_IDS } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { CHORDS, isStacked } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { endSound, isMoving } from '../model/table.ts';

export interface Measures {
  brightness: number;
  weight: number;
  richness: number;
  movement: number;
  width: number;
  crest: number;
  seconds: number;
}

export type Profile = Measures & { shape: Float64Array };

const RATE = 48000;
const LOOP_RATE = 24000;
const HARMONICS = 64;
const CHORD_SPAN = 15;
const STACK_VALUES = 6;
const WAVE_SHAPE = 2 * HARMONICS + CHORD_SPAN + STACK_VALUES;
const BANDS = 32;
const BLOCKS = 48;
const BLOCK_SECONDS = 0.05;

const unit = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** 100 Hz is 0 and 8 kHz is 1, on a log scale. */
const brightnessOf = (hz: number): number => unit(Math.log(hz / 100) / Math.log(80));

function normalise(x: Float64Array): Float64Array {
  const norm = Math.hypot(...x);
  if (norm > 0) for (let i = 0; i < x.length; i++) x[i] = x[i]! / norm;
  return x;
}

function apart(a: Float64Array, b: Float64Array): number {
  let dot = 0;
  let sizeA = 0;
  let sizeB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    sizeA += a[i]! * a[i]!;
    sizeB += b[i]! * b[i]!;
  }
  if (sizeA === 0 || sizeB === 0) return sizeA === sizeB ? 0 : 1;
  return Math.max(0, 1 - dot / Math.sqrt(sizeA * sizeB));
}

function harmonicShape({ re, im }: Spectrum): Float64Array {
  const out = new Float64Array(HARMONICS);
  for (let k = 1; k <= HARMONICS; k++) out[k - 1] = Math.hypot(re[k] ?? 0, im[k] ?? 0);
  return normalise(out);
}

/** The recipe at the far end of the movement, near enough for measuring. */
function farRecipe(sound: Sound): Recipe {
  const { recipe, style, table } = sound;
  const end = endSound(recipe, style, table);
  const p = table.motion;
  if (p === 1) return end;
  const lerp = (a: number, b: number) => (1 - p) * a + p * b;
  return makeRecipe({
    ...recipe,
    params: Object.fromEntries(
      PARAM_IDS.map((id) => [id, lerp(recipe.params[id], end.params[id])]),
    ),
    macros: Object.fromEntries(
      MACRO_IDS.map((id) => [id, lerp(recipe.macros[id], end.macros[id])]),
    ),
  });
}

function crestOf(...channels: Float64Array[]): number {
  let peak = 0;
  let sum = 0;
  let length = 0;
  for (const x of channels) {
    for (let n = 0; n < x.length; n++) {
      peak = Math.max(peak, Math.abs(x[n]!));
      sum += x[n]! * x[n]!;
    }
    length += x.length;
  }
  return sum > 0 ? peak / Math.sqrt(sum / length) : 0;
}

function widthOf(left: Float64Array, right: Float64Array): number {
  let dot = 0;
  let sizeL = 0;
  let sizeR = 0;
  for (let n = 0; n < left.length; n++) {
    dot += left[n]! * right[n]!;
    sizeL += left[n]! * left[n]!;
    sizeR += right[n]! * right[n]!;
  }
  return sizeL > 0 && sizeR > 0 ? unit(1 - dot / Math.sqrt(sizeL * sizeR)) : 0;
}

export function profileWave(sound: Sound): Profile {
  const { recipe, table, stack } = sound;
  const hz = midiToHz(recipe.midi);
  const { spectrum } = renderTone(recipe);
  const { re, im } = spectrum;

  let magnitudes = 0;
  let weighted = 0;
  let power = 0;
  let low = 0;
  let strongest = 0;
  for (let k = 1; k < re.length && k * hz < 20000; k++) {
    const m = Math.hypot(re[k]!, im[k]!);
    magnitudes += m;
    weighted += m * k * hz;
    power += m * m;
    if (k * hz < 150) low += m * m;
    strongest = Math.max(strongest, m);
  }
  let harmonics = 0;
  for (let k = 1; k <= HARMONICS; k++) {
    const m = Math.hypot(re[k]!, im[k]!);
    if (m > 0 && m >= 0.01 * strongest) harmonics++;
  }

  const start = harmonicShape(spectrum);
  const end = isMoving(table) ? harmonicShape(renderTone(farRecipe(sound)).spectrum) : start;
  const shape = new Float64Array(WAVE_SHAPE);
  shape.set(start, 0);
  shape.set(end, HARMONICS);

  const measures: Measures = {
    brightness: brightnessOf(magnitudes > 0 ? weighted / magnitudes : 0),
    weight: unit(low / power),
    richness: harmonics / HARMONICS,
    movement: unit(apart(start, end)),
    width: 0,
    crest: 0,
    seconds: planLoop(recipe.midi, RATE).length / RATE,
  };

  if (stack && isStacked(stack)) {
    const loop = renderLong(
      { ...sound, table: { ...table, waves: 4 }, stack: { ...stack, seconds: 1 } },
      LOOP_RATE,
      'matched',
    );
    measures.movement = unit(measures.movement + 0.3 * stack.wander);
    measures.width = widthOf(loop.left, loop.right);
    measures.crest = crestOf(loop.left, loop.right);
    measures.seconds = stack.seconds;
    for (const interval of CHORDS[stack.chord]) shape[2 * HARMONICS + interval] = 1;
    shape.set(
      [stack.thick, stack.detune, stack.width, stack.wander, stack.seconds / 8, stack.sweeps / 8],
      2 * HARMONICS + CHORD_SPAN,
    );
  } else {
    measures.crest = crestOf(synthesise(spectrum, 2048));
    shape[2 * HARMONICS] = 1;
  }
  return { ...measures, shape };
}

/** Power in each bin of a stretch of samples, padded to a power of two. */
function powerSpectrum(samples: Float64Array): { power: Float64Array; binHz: number } {
  let size = 1024;
  while (size < samples.length && size < 1 << 17) size *= 2;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(samples.subarray(0, size));
  fft(re, im);
  const power = new Float64Array(size / 2);
  for (let k = 1; k < size / 2; k++) power[k] = re[k]! * re[k]! + im[k]! * im[k]!;
  return { power, binHz: RATE / size };
}

/** Magnitudes in log-spaced bands from 20 Hz to 20 kHz. */
function bandShape(samples: Float64Array): Float64Array {
  const { power, binHz } = powerSpectrum(samples);
  const out = new Float64Array(BANDS);
  for (let k = 1; k < power.length; k++) {
    const band = Math.floor((BANDS * Math.log((k * binHz) / 20)) / Math.log(1000));
    if (band >= 0 && band < BANDS) out[band] = out[band]! + power[k]!;
  }
  return normalise(out.map(Math.sqrt));
}

export function profileHit(shot: Shot, recipe: Recipe): Profile {
  const samples = renderShot(shot, recipe, RATE);
  const { power, binHz } = powerSpectrum(samples);

  let total = 0;
  let weighted = 0;
  let low = 0;
  let logs = 0;
  let bins = 0;
  for (let k = 1; k < power.length && k * binHz <= 20000; k++) {
    const hz = k * binHz;
    const p = power[k]!;
    total += p;
    weighted += p * hz;
    if (hz < 150) low += p;
    if (hz >= 20) {
      logs += Math.log(p + 1e-20);
      bins++;
    }
  }

  const half = samples.length >> 1;
  const shape = new Float64Array(BANDS + BLOCKS);
  shape.set(bandShape(samples), 0);
  const block = Math.round(BLOCK_SECONDS * RATE);
  const envelope = new Float64Array(BLOCKS);
  for (let n = 0; n < samples.length; n++) {
    const i = Math.min(BLOCKS - 1, Math.floor(n / block));
    envelope[i] = envelope[i]! + samples[n]! * samples[n]!;
  }
  shape.set(normalise(envelope.map(Math.sqrt)), BANDS);

  return {
    brightness: brightnessOf(total > 0 ? weighted / total : 0),
    weight: unit(low / total),
    // Spectral flatness stays small even for pure noise, which reaches about 0.2 here.
    richness: unit(Math.exp(logs / bins) / (total / bins) / 0.2),
    movement: unit(apart(bandShape(samples.subarray(0, half)), bandShape(samples.subarray(half)))),
    width: 0,
    crest: crestOf(samples),
    seconds: samples.length / RATE,
    shape,
  };
}

function plain({ shape: _, ...measures }: Profile): Measures {
  return measures;
}

export function measureWave(sound: Sound): Measures {
  return plain(profileWave(sound));
}

export function measureHit(shot: Shot, recipe: Recipe): Measures {
  return plain(profileHit(shot, recipe));
}

export function describeMeasures(m: Measures, kind: 'wave' | 'hit'): string {
  const words = [
    m.brightness < 0.35 ? 'dark' : m.brightness < 0.65 ? 'mid-bright' : 'bright',
    m.weight < 0.15 ? 'light' : m.weight < 0.5 ? 'balanced' : 'heavy',
    kind === 'hit'
      ? m.richness < 0.1
        ? 'tonal'
        : m.richness < 0.4
          ? 'gritty'
          : 'noisy'
      : m.richness < 0.15
        ? 'pure'
        : m.richness < 0.6
          ? 'rich'
          : 'dense',
  ];
  // Most hits change a little simply because they decay.
  if (m.movement > (kind === 'hit' ? 0.3 : 0.05)) words.push('moving');
  if (m.width > 0.1) words.push('wide');
  if (kind === 'hit' && m.seconds < 0.15) words.push('short');
  if (kind === 'hit' && m.seconds > 0.6) words.push('long');
  return words.join(', ');
}

/** 0 for sounds that are alike. Both must be of the same kind. */
export function difference(a: Profile, b: Profile): number {
  const x = a.shape;
  const y = b.shape;
  const part = (from: number, to: number) => apart(x.subarray(from, to), y.subarray(from, to));
  if (x.length !== y.length) return 1;
  if (x.length !== WAVE_SHAPE) return Math.max(part(0, BANDS), part(BANDS, BANDS + BLOCKS));
  let stack = 0;
  for (let i = WAVE_SHAPE - STACK_VALUES; i < WAVE_SHAPE; i++) {
    stack = Math.max(stack, Math.abs(x[i]! - y[i]!));
  }
  return Math.max(
    part(0, HARMONICS),
    part(HARMONICS, 2 * HARMONICS),
    part(2 * HARMONICS, 2 * HARMONICS + CHORD_SPAN),
    0.1 * stack,
  );
}
