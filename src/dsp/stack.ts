import { centsBetween, midiToHz } from '../model/pitch.ts';
import type { Stack } from '../model/stack.ts';
import { CHORDS, NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { endSound, isMoving } from '../model/table.ts';
import { synthesise } from './fft.ts';
import type { LevelMode, Tone } from './render.ts';
import { finish, renderTone } from './render.ts';
import { createRng, mixSeed } from './rng.ts';
import { renderWaves } from './table.ts';

const TABLE_SIZE = 4096;
// One point before the cycle and two after it, so the cubic read never wraps.
const STRIDE = TABLE_SIZE + 3;
const MAX_NOTES = 5;
const MAX_VOICES = 9;
const DRAWS = 8;

export interface LongPlan {
  cycles: number;
  length: number;
  hz: number;
  cents: number;
}

export function planLong(midi: number, sampleRate: number, seconds: number): LongPlan {
  const targetHz = midiToHz(midi);
  const cycles = Math.max(1, Math.round(seconds * targetHz));
  const length = Math.round((cycles * sampleRate) / targetHz);
  const hz = (cycles * sampleRate) / length;
  return { cycles, length, hz, cents: centsBetween(hz, targetHz) };
}

export interface LongLoop {
  left: Float64Array;
  right: Float64Array;
  plan: LongPlan;
}

interface Voice {
  /** Whole cycles in the loop. */
  cycles: number;
  left: number;
  right: number;
  phase: number;
  /** Whole wander cycles in the loop. */
  rate1: number;
  rate2: number;
  angle1: number;
  angle2: number;
  anglePhase: number;
  /** -0.5..0.5, how far this voice strays along the movement. */
  stray: number;
}

/** The voices of each note of the chord. */
function planVoices(stack: Stack, cycles: number, seed: number): Voice[][] {
  const rng = createRng(mixSeed(seed, 200));
  // Drawn for the largest stack, so that no setting shifts another voice's numbers.
  const draws = Float64Array.from({ length: MAX_NOTES * MAX_VOICES * DRAWS }, rng);
  const intervals: readonly number[] = CHORDS[stack.chord];
  const count = stack.thick > 0 ? stack.voices : 1;
  const side = stack.thick ** 0.7;
  const spread = (v: number) => (count === 1 ? 0 : (2 * v - (count - 1)) / (count - 1));
  const smallest = count % 2 === 1 ? 0 : 1 / (count - 1);

  return intervals.map((interval, note) => {
    const noteCycles = Math.round(cycles * 2 ** (interval / 12));
    return Array.from({ length: count }, (_, v): Voice => {
      const at = (note * MAX_VOICES + v) * DRAWS;
      const draw = (i: number) => draws[at + i]!;
      const even = spread(v);
      const centre = count === 1 || 2 * v === count - 1;
      const outermost = v === 0 || v === count - 1;
      const u = centre || outermost ? even : even + (draw(0) - 0.5) * 0.3 * (2 / (count - 1));
      const cents = u * 60 * stack.detune * (0.3 + 0.7 * stack.thick);
      const core = Math.abs(even) - smallest < 1e-9;
      const gain = (core ? 1 : side) / Math.sqrt(intervals.length);
      const pan = stack.width * u * (v % 2 === 0 ? 1 : -1);
      return {
        cycles: Math.max(1, Math.round(noteCycles * 2 ** (cents / 1200))),
        left: gain * Math.cos(((1 + pan) * Math.PI) / 4),
        // The sine of the left's angle, written so that the centre is exactly equal on both sides.
        right: gain * Math.cos(((1 - pan) * Math.PI) / 4),
        phase: note === 0 && centre ? 0 : draw(1),
        rate1: 1 + Math.floor(draw(2) * 4),
        rate2: 1 + Math.floor(draw(3) * 4),
        angle1: draw(4) * 2 * Math.PI,
        angle2: draw(5) * 2 * Math.PI,
        anglePhase: draw(6) * 2 * Math.PI,
        stray: draw(7) - 0.5,
      };
    });
  });
}

/** Every wave as a matched single cycle with no more than `harmonics` harmonics. */
function waveTables(tones: readonly Tone[], harmonics: number): Float64Array {
  const tables = new Float64Array(tones.length * STRIDE);
  tones.forEach(({ spectrum: { re, im } }, i) => {
    const limited = { re: re.subarray(0, harmonics + 1), im: im.subarray(0, harmonics + 1) };
    const wave = finish(synthesise(limited, TABLE_SIZE), 'matched');
    const start = i * STRIDE;
    tables[start] = wave[TABLE_SIZE - 1]!;
    tables.set(wave, start + 1);
    tables[start + TABLE_SIZE + 1] = wave[0]!;
    tables[start + TABLE_SIZE + 2] = wave[1]!;
  });
  return tables;
}

/** Where the sweep is in the table (0..1) at `phase` of the loop, leaving out each voice's stray. */
export function sweepPlace(phase: number, sweeps: number): number {
  const x = (sweeps * phase) % 1;
  return 1 - Math.abs(2 * x - 1);
}

/** 4-point cubic Hermite between t[i] and t[i + 1]. */
function cubic(t: Float64Array, i: number, f: number): number {
  const y0 = t[i - 1]!;
  const y1 = t[i]!;
  const y2 = t[i + 1]!;
  const y3 = t[i + 2]!;
  const c2 = 2 * y0 - 5 * y1 + 4 * y2 - y3;
  const c3 = 3 * (y1 - y2) + y3 - y0;
  return y1 + 0.5 * f * (y2 - y0 + f * (c2 + f * c3));
}

function addVoice(
  left: Float64Array,
  right: Float64Array,
  tables: Float64Array,
  voice: Voice,
  wander: number,
  sweeps: number,
): void {
  const length = left.length;
  const last = tables.length / STRIDE - 1;
  const step = (2 * Math.PI) / length;
  const swell = 0.3 * wander;
  const depth = (wander * 0.007 * voice.cycles) / (2 * Math.PI * voice.rate1);
  const shift = 0.25 * wander * voice.stray;
  const gainLeft = voice.left;
  const gainRight = voice.right;

  // The wander sines run as rotations, which is far cheaper than Math.sin for every sample.
  const cos1 = Math.cos(voice.rate1 * step);
  const sin1 = Math.sin(voice.rate1 * step);
  const cos2 = Math.cos(voice.rate2 * step);
  const sin2 = Math.sin(voice.rate2 * step);
  let s1 = Math.sin(voice.angle1);
  let c1 = Math.cos(voice.angle1);
  let s2 = Math.sin(voice.angle2);
  let c2 = Math.cos(voice.angle2);
  let sp = Math.sin(voice.anglePhase);
  let cp = Math.cos(voice.anglePhase);

  // Cycles · n modulo the length, kept in whole numbers so that the loop closes exactly.
  let turn = 0;
  for (let n = 0; n < length; n++) {
    let phase = voice.phase + turn / length + depth * sp;
    phase -= Math.floor(phase);
    const position = phase * TABLE_SIZE;
    const whole = position | 0;
    const f = position - whole;
    const i = 1 + (whole & (TABLE_SIZE - 1));

    let value: number;
    if (last === 0) {
      value = cubic(tables, i, f);
    } else {
      let x = (sweeps * n) / length + shift;
      x -= Math.floor(x);
      const wave = (1 - Math.abs(2 * x - 1)) * last;
      const below = Math.min(last - 1, wave | 0);
      const a = cubic(tables, below * STRIDE + i, f);
      const b = cubic(tables, (below + 1) * STRIDE + i, f);
      value = a + (b - a) * (wave - below);
    }

    value *= 1 + swell * (s1 + s2);
    left[n] = left[n]! + value * gainLeft;
    right[n] = right[n]! + value * gainRight;

    turn += voice.cycles;
    if (turn >= length) turn %= length;
    let s = s1 * cos1 + c1 * sin1;
    c1 = c1 * cos1 - s1 * sin1;
    s1 = s;
    s = s2 * cos2 + c2 * sin2;
    c2 = c2 * cos2 - s2 * sin2;
    s2 = s;
    s = sp * cos1 + cp * sin1;
    cp = cp * cos1 - sp * sin1;
    sp = s;
  }
}

function removeMean(x: Float64Array): void {
  let sum = 0;
  for (let n = 0; n < x.length; n++) sum += x[n]!;
  const mean = sum / x.length;
  for (let n = 0; n < x.length; n++) x[n] = x[n]! - mean;
}

/** The quietest sample among the first `span` at which left + right rises through zero. */
function loopStart(left: Float64Array, right: Float64Array, span: number): number {
  const length = left.length;
  let start = 0;
  let best = Infinity;
  let before = left[length - 1]! + right[length - 1]!;
  for (let n = 0; n < span; n++) {
    const sum = left[n]! + right[n]!;
    if (before <= 0 && sum > 0) {
      const size = Math.abs(left[n]!) + Math.abs(right[n]!);
      if (size < best) {
        best = size;
        start = n;
      }
    }
    before = sum;
  }
  return start;
}

/** Removes each channel's mean, picks the loop's start and levels both channels as one. */
function finishStereo(left: Float64Array, right: Float64Array, level: LevelMode, plan: LongPlan) {
  removeMean(left);
  removeMean(right);
  const { length, cycles } = plan;
  // Only the first four cycles, so that a moving loop still begins at the start sound.
  const start = loopStart(left, right, Math.min(length, Math.ceil((4 * length) / cycles)));
  const joined = new Float64Array(2 * length);
  joined.set(left.subarray(start), 0);
  joined.set(left.subarray(0, start), length - start);
  joined.set(right.subarray(start), length);
  joined.set(right.subarray(0, start), 2 * length - start);
  const out = finish(joined, level);
  return { left: out.slice(0, length), right: out.slice(length), plan };
}

/** Renders a seamless stereo loop, yielding the progress (0..1) after each voice. */
export function* longLoopSteps(
  sound: Sound,
  sampleRate: number,
  level: LevelMode,
): Generator<number, LongLoop> {
  const { recipe, style, table, stack = NO_STACK } = sound;
  const plan = planLong(recipe.midi, sampleRate, stack.seconds);
  const tones = isMoving(table)
    ? [...renderWaves(recipe, endSound(recipe, style, table), { ...table, path: 'forward' })]
    : [renderTone(recipe)];
  const notes = planVoices(stack, plan.cycles, recipe.seed);
  const total = notes.reduce((sum, voices) => sum + voices.length, 0);
  const left = new Float64Array(plan.length);
  const right = new Float64Array(plan.length);

  let done = 0;
  for (const voices of notes) {
    const highest = voices.reduce((max, voice) => Math.max(max, voice.cycles), 1);
    const hz = (highest * sampleRate) / plan.length;
    const tables = waveTables(tones, Math.floor((sampleRate / 2 - 500) / hz));
    for (const voice of voices) {
      addVoice(left, right, tables, voice, stack.wander, stack.sweeps);
      done++;
      yield done / total;
    }
  }
  return finishStereo(left, right, level, plan);
}

export function renderLong(sound: Sound, sampleRate: number, level: LevelMode): LongLoop {
  const steps = longLoopSteps(sound, sampleRate, level);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** For each column: the minimum and maximum of the left, then of the right. */
export function loopPeaks(
  left: ArrayLike<number>,
  right: ArrayLike<number>,
  columns: number,
): Float32Array {
  const peaks = new Float32Array(columns * 4);
  for (let column = 0; column < columns; column++) {
    const from = Math.floor((column * left.length) / columns);
    const to = Math.max(from + 1, Math.floor(((column + 1) * left.length) / columns));
    let minLeft = Infinity;
    let maxLeft = -Infinity;
    let minRight = Infinity;
    let maxRight = -Infinity;
    for (let n = from; n < to; n++) {
      minLeft = Math.min(minLeft, left[n]!);
      maxLeft = Math.max(maxLeft, left[n]!);
      minRight = Math.min(minRight, right[n]!);
      maxRight = Math.max(maxRight, right[n]!);
    }
    peaks.set([minLeft, maxLeft, minRight, maxRight], column * 4);
  }
  return peaks;
}
