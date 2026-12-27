import { createRng, mixSeed } from '../dsp/rng.ts';

const SMOOTH_POINTS = 2049;
const CRUSH_POINTS = 4097;
const TAIL_SEED = 0x7a11;

function curve(shape: (x: number) => number, points = SMOOTH_POINTS): Float32Array<ArrayBuffer> {
  const out = new Float32Array(points);
  const last = points - 1;
  for (let i = 0; i <= last; i++) out[i] = shape((2 * i - last) / last);
  return out;
}

export function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const gain = 1 + 9 * amount;
  return curve((x) => Math.tanh(gain * x) / Math.tanh(gain));
}

export function folderCurve(amount: number): Float32Array<ArrayBuffer> {
  const gain = (Math.PI / 2) * (1 + 4 * amount);
  return curve((x) => Math.sin(gain * x));
}

/** Quantiser steps on each side of zero. */
export function crushSteps(amount: number): number {
  return Math.max(1, Math.round(2 ** (7 - 6 * amount)));
}

/** Mid-tread, so silence stays silent. */
export function crushCurve(amount: number): Float32Array<ArrayBuffer> {
  const m = crushSteps(amount);
  return curve((x) => (Math.sign(x) * Math.round(Math.abs(x) * m)) / m, CRUSH_POINTS);
}

/** One channel of decaying noise, 60 dB down at the end, with no offset. */
function tailChannel(length: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const noise = new Float64Array(length);
  const envelope = new Float64Array(length);
  let weighted = 0;
  let total = 0;
  for (let n = 0; n < length; n++) {
    noise[n] = 2 * rng() - 1;
    envelope[n] = 10 ** ((-3 * n) / length);
    weighted += noise[n]! * envelope[n]!;
    total += envelope[n]!;
  }
  const offset = weighted / total;
  const out = new Float32Array(length);
  for (let n = 0; n < length; n++) out[n] = 0.5 * (noise[n]! - offset) * envelope[n]!;
  return out;
}

export function reverbTail(sampleRate: number, seconds = 2.5): [Float32Array, Float32Array] {
  const length = Math.round(sampleRate * seconds);
  return [tailChannel(length, mixSeed(TAIL_SEED, 1)), tailChannel(length, mixSeed(TAIL_SEED, 2))];
}
