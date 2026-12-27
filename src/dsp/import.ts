import { CYCLE_POINTS, MAX_CYCLES } from './cycles.ts';
import type { Spectrum } from './fft.ts';
import { fft, ifft, synthesise } from './fft.ts';

export interface PitchGuess {
  hz: number;
  clarity: number;
}

export interface ImportOptions {
  hz: number;
  from: number;
  to: number;
  count: number;
}

const MIN_HZ = 30;
const MAX_HZ = 1500;
const PITCH_WINDOWS = 24;
const MIN_PITCH_SAMPLES = 256;
const YIN_THRESHOLD = 0.1;
const CONFIDENT = 0.75;
// -48 dB
const SILENCE_RATIO = 10 ** (-48 / 20);
const MAX_HARMONICS = 255;
const ROTATIONS = 128;
const WEAK_FUNDAMENTAL = 0.05;

function sampleAt(x: Float32Array, i: number): number {
  const v = x[i];
  return v !== undefined && Number.isFinite(v) ? v : 0;
}

function peakOf(x: Float32Array, start: number, end: number): number {
  let peak = 0;
  for (let i = Math.max(0, start); i < Math.min(x.length, end); i++) {
    const v = Math.abs(sampleAt(x, i));
    if (v > peak) peak = v;
  }
  return peak;
}

export function trimSilence(x: Float32Array): { from: number; to: number } {
  const floor = peakOf(x, 0, x.length) * SILENCE_RATIO;
  if (floor === 0) return { from: 0, to: 1 };
  let first = 0;
  while (Math.abs(sampleAt(x, first)) < floor) first++;
  let last = x.length - 1;
  while (Math.abs(sampleAt(x, last)) < floor) last--;
  return { from: first / x.length, to: (last + 1) / x.length };
}

/** YIN on `width + maxLag` samples from `start`, the difference function taken through an FFT. */
function yin(
  x: Float32Array,
  start: number,
  width: number,
  minLag: number,
  maxLag: number,
  floor: number,
): { lag: number; clarity: number } | null {
  const length = width + maxLag;
  let size = 1;
  while (size < length) size <<= 1;
  const segment = new Float64Array(size);
  let mean = 0;
  for (let i = 0; i < length; i++) {
    segment[i] = sampleAt(x, start + i);
    mean += segment[i]!;
  }
  mean /= length;
  const energy = new Float64Array(length + 1);
  for (let i = 0; i < length; i++) {
    segment[i] = segment[i]! - mean;
    energy[i + 1] = energy[i]! + segment[i]! * segment[i]!;
  }
  if (Math.sqrt(energy[length]! / length) <= floor) return null;

  const headRe = new Float64Array(size);
  headRe.set(segment.subarray(0, width));
  const headIm = new Float64Array(size);
  const re = segment.slice();
  const im = new Float64Array(size);
  fft(headRe, headIm);
  fft(re, im);
  for (let i = 0; i < size; i++) {
    const r = headRe[i]! * re[i]! + headIm[i]! * im[i]!;
    im[i] = headRe[i]! * im[i]! - headIm[i]! * re[i]!;
    re[i] = r;
  }
  ifft(re, im);

  const difference = new Float64Array(maxLag + 1);
  const normalised = new Float64Array(maxLag + 1).fill(1);
  let sum = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    const d = Math.max(0, energy[width]! + energy[lag + width]! - energy[lag]! - 2 * re[lag]!);
    difference[lag] = d;
    sum += d;
    if (sum > 0) normalised[lag] = (d * lag) / sum;
  }

  let best = -1;
  for (let lag = minLag; lag < maxLag; lag++) {
    if (normalised[lag]! < YIN_THRESHOLD) {
      best = lag;
      while (best + 1 < maxLag && normalised[best + 1]! < normalised[best]!) best++;
      break;
    }
  }
  if (best < 0) {
    best = minLag;
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (normalised[lag]! < normalised[best]!) best = lag;
    }
  }
  const a = difference[best - 1]!;
  const b = difference[best]!;
  const c = difference[best + 1]!;
  const curve = a - 2 * b + c;
  const shift = curve > 0 ? Math.max(-1, Math.min(1, (a - c) / (2 * curve))) : 0;
  return { lag: best + shift, clarity: Math.max(0, Math.min(1, 1 - normalised[best]!)) };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

export function detectPitch(x: Float32Array, sampleRate: number): PitchGuess | null {
  const n = x.length;
  if (n < MIN_PITCH_SAMPLES) return null;
  const longest = Math.ceil(sampleRate / MIN_HZ) + 2;
  const maxLag = Math.min(longest, n >> 1);
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_HZ));
  if (maxLag <= minLag + 2) return null;
  const width = Math.min(longest, n - maxLag);
  const span = width + maxLag;
  const floor = Math.max(1e-6, peakOf(x, 0, n) * SILENCE_RATIO);

  const range = trimSilence(x);
  const first = Math.round(range.from * n);
  const room = Math.max(0, Math.round(range.to * n) - first - span);
  const windows = room > 0 ? PITCH_WINDOWS : 1;

  const hz: number[] = [];
  const clarity: number[] = [];
  for (let i = 0; i < windows; i++) {
    const offset = windows > 1 ? Math.round((i * room) / (windows - 1)) : 0;
    const start = Math.max(0, Math.min(n - span, first + offset));
    const found = yin(x, start, width, minLag, maxLag, floor);
    if (!found || found.clarity < CONFIDENT) continue;
    const value = sampleRate / found.lag;
    if (value < MIN_HZ * 0.99 || value > MAX_HZ * 1.01) continue;
    hz.push(value);
    clarity.push(found.clarity);
  }
  if (hz.length === 0) return null;
  return { hz: median(hz), clarity: median(clarity) };
}

/** The period near `period`, by normalised autocorrelation inside the window. */
function refinePeriod(x: Float32Array, start: number, length: number, period: number): number {
  const low = Math.max(2, Math.floor(period * 0.94));
  const high = Math.ceil(period * 1.06);
  const overlap = Math.floor(length) - high - 1;
  if (overlap < period / 2) return period;
  const first = Math.round(start);
  const scores: number[] = [];
  for (let lag = low - 1; lag <= high + 1; lag++) {
    let sumA = 0;
    let sumB = 0;
    let aa = 0;
    let bb = 0;
    let ab = 0;
    for (let i = first; i < first + overlap; i++) {
      const a = sampleAt(x, i);
      const b = sampleAt(x, i + lag);
      sumA += a;
      sumB += b;
      aa += a * a;
      bb += b * b;
      ab += a * b;
    }
    const scale = Math.sqrt(
      Math.max(0, aa - (sumA * sumA) / overlap) * Math.max(0, bb - (sumB * sumB) / overlap),
    );
    scores.push(scale > 0 ? (ab - (sumA * sumB) / overlap) / scale : 0);
  }
  let best = 1;
  for (let i = 2; i < scores.length - 1; i++) if (scores[i]! > scores[best]!) best = i;
  const a = scores[best - 1]!;
  const b = scores[best]!;
  const c = scores[best + 1]!;
  // a best lag that is no peak, or a poor one, says nothing about the period
  if (b < 0.5 || a > b || c > b) return period;
  const curve = a - 2 * b + c;
  const shift = curve < 0 ? (a - c) / (2 * curve) : 0;
  return low - 1 + best + shift;
}

function project(
  x: Float32Array,
  start: number,
  length: number,
  period: number,
  harmonics: number,
): Spectrum {
  const first = Math.ceil(start);
  const size = Math.max(1, Math.floor(start + length) - first + 1);
  const windowed = new Float64Array(size);
  let total = 0;
  let mean = 0;
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (first + i - start)) / length);
    total += window[i]!;
    mean += window[i]! * sampleAt(x, first + i);
  }
  mean = total > 0 ? mean / total : 0;
  for (let i = 0; i < size; i++) windowed[i] = window[i]! * (sampleAt(x, first + i) - mean);

  const re = new Float64Array(harmonics + 1);
  const im = new Float64Array(harmonics + 1);
  if (total <= 0) return { re, im };
  for (let k = 1; k <= harmonics; k++) {
    const step = (2 * Math.PI * k) / period;
    const turnRe = Math.cos(step);
    const turnIm = Math.sin(step);
    let cos = Math.cos(step * (first - start));
    let sin = Math.sin(step * (first - start));
    let a = 0;
    let b = 0;
    for (let i = 0; i < size; i++) {
      a += windowed[i]! * cos;
      b -= windowed[i]! * sin;
      const c = cos * turnRe - sin * turnIm;
      sin = sin * turnRe + cos * turnIm;
      cos = c;
    }
    re[k] = (2 * a) / total;
    im[k] = (2 * b) / total;
  }
  return { re, im };
}

function rotate(spectrum: Spectrum, angle: number): Spectrum {
  const re = new Float64Array(spectrum.re.length);
  const im = new Float64Array(spectrum.im.length);
  for (let k = 1; k < re.length; k++) {
    const cos = Math.cos(k * angle);
    const sin = Math.sin(k * angle);
    re[k] = spectrum.re[k]! * cos - spectrum.im[k]! * sin;
    im[k] = spectrum.re[k]! * sin + spectrum.im[k]! * cos;
  }
  return { re, im };
}

function align(spectrum: Spectrum, previous: Spectrum | null): Spectrum {
  const { re, im } = spectrum;
  let strongest = 0;
  for (let k = 1; k < re.length; k++) strongest = Math.max(strongest, Math.hypot(re[k]!, im[k]!));
  const first = Math.hypot(re[1]!, im[1]!);
  if (!previous || first >= WEAK_FUNDAMENTAL * strongest) {
    return rotate(spectrum, -Math.PI / 2 - Math.atan2(im[1]!, re[1]!));
  }
  let best = spectrum;
  let score = -Infinity;
  for (let j = 0; j < ROTATIONS; j++) {
    const turned = rotate(spectrum, (2 * Math.PI * j) / ROTATIONS);
    let match = 0;
    for (let k = 1; k < re.length; k++) {
      match += turned.re[k]! * previous.re[k]! + turned.im[k]! * previous.im[k]!;
    }
    if (match > score) {
      score = match;
      best = turned;
    }
  }
  return best;
}

export function extractCycles(
  x: Float32Array,
  sampleRate: number,
  o: ImportOptions,
): Float64Array[] {
  const n = x.length;
  const peak = peakOf(x, 0, n);
  if (peak === 0 || !(o.hz > 0)) return [];
  const floor = peak * SILENCE_RATIO;
  const clamp01 = (v: number): number => (v >= 0 ? Math.min(1, v) : 0);
  const start = Math.min(clamp01(o.from), clamp01(o.to)) * n;
  const end = Math.max(clamp01(o.from), clamp01(o.to)) * n;
  const count = Math.max(1, Math.min(MAX_CYCLES, Math.round(o.count) || 1));
  const period = sampleRate / o.hz;
  const harmonics = Math.max(1, Math.min(MAX_HARMONICS, Math.floor((0.45 * sampleRate) / o.hz)));
  const periods = end - start >= 4 * period ? 4 : 2;
  const span = periods * period;

  const cycles: Float64Array[] = [];
  let previous: Spectrum | null = null;
  const take = (centre: number, inside = true): void => {
    // inside the file when it is long enough, else centred on what there is
    const fitted = n >= span ? Math.max(0, Math.min(n - span, centre - span / 2)) : (n - span) / 2;
    // unfitted, the centre keeps the full weight of the Hann window even at an end of the file
    const from = inside ? fitted : centre - span / 2;
    if (peakOf(x, Math.floor(from), Math.ceil(from + span)) < floor) return;
    const refined = refinePeriod(x, from, span, period);
    const length = Math.min(periods * refined, Math.max(n, span));
    const at = from + (span - length) / 2;
    const spectrum = project(x, at, length, refined, harmonics);
    if (!spectrum.re.some((v, k) => Math.hypot(v, spectrum.im[k]!) > floor * 0.01)) return;
    previous = align(spectrum, previous);
    cycles.push(synthesise(previous, CYCLE_POINTS));
  };

  const room = Math.max(0, end - start - span);
  for (let i = 0; i < count; i++) {
    if (count === 1) take((start + end) / 2);
    else take(Math.min(start + span / 2, (start + end) / 2) + (i * room) / (count - 1));
  }

  if (cycles.length === 0) {
    // every spot was silent: fall back to the loudest sample, in the range if it has one
    let loudest = -1;
    let level = 0;
    for (let i = Math.floor(start); i < Math.ceil(end) && i < n; i++) {
      const v = Math.abs(sampleAt(x, i));
      if (v > level) {
        level = v;
        loudest = i;
      }
    }
    if (level < floor) loudest = x.findIndex((v) => Math.abs(v) === peak);
    take(loudest, false);
  }
  return cycles;
}
