import { describe, expect, it } from 'vitest';
import { fft, ifft } from '../src/dsp/fft.ts';
import { createRng } from '../src/dsp/rng.ts';
import { renderShot, shotPeaks } from '../src/dsp/shot.ts';
import { midiToHz } from '../src/model/pitch.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import type { Shot } from '../src/model/shot.ts';
import { FACTORY_SHOTS, makeShot, SHOT_KINDS, SHOT_PARAMS } from '../src/model/shot.ts';

const RATE = 48000;
const PEAK = 10 ** (-0.3 / 20);
const recipe = makeRecipe({ midi: 36 });

function expectSound(shot: Shot): void {
  const x = renderShot(shot, recipe, RATE);
  const label = JSON.stringify(shot);
  let peak = 0;
  let sum = 0;
  let finite = true;
  for (const v of x) {
    finite &&= Number.isFinite(v);
    peak = Math.max(peak, Math.abs(v));
    sum += v;
  }
  expect(finite, label).toBe(true);
  expect(Math.abs(peak - PEAK), label).toBeLessThan(1e-3);
  expect(Math.abs(sum / x.length), label).toBeLessThan(1e-3);
  expect(Math.abs(x[0]!), label).toBeLessThan(0.02);
  expect(Math.abs(x[x.length - 1]!), label).toBeLessThan(1e-3);
  expect(x.length, label).toBeGreaterThanOrEqual(0.06 * RATE);
  expect(x.length, label).toBeLessThanOrEqual(Math.round(2.46 * RATE));
}

/** Share of the energy below a frequency. */
function below(x: Float64Array, hz: number): number {
  const size = 1 << 17;
  const re = new Float64Array(size);
  re.set(x.subarray(0, size));
  const im = new Float64Array(size);
  fft(re, im);
  let low = 0;
  let total = 0;
  for (let k = 1; k < size / 2; k++) {
    const energy = re[k]! ** 2 + im[k]! ** 2;
    total += energy;
    if ((k * RATE) / size < hz) low += energy;
  }
  return low / total;
}

/** Power-weighted mean frequency. */
function centroid(x: Float64Array): number {
  const size = 1 << 17;
  const re = new Float64Array(size);
  re.set(x.subarray(0, size));
  const im = new Float64Array(size);
  fft(re, im);
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < size / 2; k++) {
    const energy = re[k]! ** 2 + im[k]! ** 2;
    total += energy;
    weighted += (energy * k * RATE) / size;
  }
  return weighted / total;
}

/** Level in the first 10 ms of what lies above a frequency, against all of it, in dB. */
function clickLevel(x: Float64Array, hz: number): number {
  const size = 1 << 17;
  const re = new Float64Array(size);
  re.set(x.subarray(0, size));
  const im = new Float64Array(size);
  fft(re, im);
  for (let k = 0; k < size; k++) {
    if ((Math.min(k, size - k) * RATE) / size < hz) {
      re[k] = 0;
      im[k] = 0;
    }
  }
  ifft(re, im);
  let high = 0;
  let total = 0;
  for (let n = 0; n < 0.01 * RATE; n++) {
    high += re[n]! ** 2;
    total += x[n]! ** 2;
  }
  return 10 * Math.log10(high / total);
}

function factory(name: string): Float64Array {
  const found = FACTORY_SHOTS.find((entry) => entry.name === name)!;
  return renderShot(found.shot, recipe, RATE);
}

/** Mean frequency from the rising zero crossings between two times. */
function pitch(x: Float64Array, from: number, to: number): number {
  const crossings: number[] = [];
  for (let n = Math.floor(from * RATE); n < Math.floor(to * RATE); n++) {
    const a = x[n]!;
    const b = x[n + 1]!;
    if (a <= 0 && b > 0) crossings.push(n - a / (b - a));
  }
  const span = crossings[crossings.length - 1]! - crossings[0]!;
  return ((crossings.length - 1) * RATE) / span;
}

describe('renderShot', () => {
  it('is clean for every kind and both bodies', () => {
    for (const kind of SHOT_KINDS) {
      for (const body of ['sine', 'sound'] as const) expectSound(makeShot({ kind, body }));
    }
  });

  it('is clean for random shots', () => {
    const rng = createRng(11);
    for (let i = 0; i < 200; i++) {
      const params = Object.fromEntries(SHOT_PARAMS.map((id) => [id, rng()]));
      expectSound(
        makeShot({
          ...params,
          seed: i,
          kind: SHOT_KINDS[i % SHOT_KINDS.length]!,
          midi: 24 + Math.floor(rng() * 61),
          body: rng() < 0.5 ? 'sine' : 'sound',
        }),
      );
    }
  });

  it('is never silent at either end of a param', () => {
    for (const kind of SHOT_KINDS) {
      for (const id of SHOT_PARAMS) {
        for (const value of [0, 1]) expectSound(makeShot({ kind, [id]: value }));
      }
    }
  });

  it('is deterministic', () => {
    for (const kind of SHOT_KINDS) {
      const shot = makeShot({ kind });
      expect(renderShot(shot, recipe, RATE)).toEqual(renderShot(shot, recipe, RATE));
    }
  });

  it('lets a kick fall to its note', () => {
    const shot = makeShot({ kind: 'kick', decay: 0.8, noise: 0 });
    const x = renderShot(shot, recipe, RATE);
    const early = pitch(x, 0, 0.03);
    const late = pitch(x, 0.25, 0.55);
    expect(early).toBeGreaterThan(late * 1.5);
    expect(Math.abs(1200 * Math.log2(late / midiToHz(shot.midi)))).toBeLessThan(5);
  });

  it('gets longer with decay', () => {
    for (const kind of SHOT_KINDS) {
      const short = renderShot(makeShot({ kind, decay: 0.2 }), recipe, RATE);
      const long = renderShot(makeShot({ kind, decay: 0.9 }), recipe, RATE);
      expect(long.length).toBeGreaterThan(short.length);
    }
  });

  it('keeps hats high and kicks low', () => {
    expect(below(renderShot(makeShot({ kind: 'hat' }), recipe, RATE), 4000)).toBeLessThan(0.5);
    expect(below(renderShot(makeShot({ kind: 'kick' }), recipe, RATE), 300)).toBeGreaterThan(0.5);
  });

  it('keeps the factory hats full, the tin one brighter', () => {
    const tin = centroid(factory('Tin Hat'));
    const open = centroid(factory('Open Hat'));
    for (const value of [tin, open]) {
      expect(value).toBeGreaterThan(8500);
      expect(value).toBeLessThan(12000);
    }
    expect(tin).toBeGreaterThan(open);
    for (const name of ['Tin Hat', 'Open Hat']) {
      expect(below(factory(name), 4000), name).toBeLessThan(0.5);
    }
  });

  it('gives Deep Kick an audible click', () => {
    const level = clickLevel(factory('Deep Kick'), 1500);
    expect(level).toBeGreaterThan(-26);
    expect(level).toBeLessThan(-22);
  });

  it('adds harmonics with drive', () => {
    const base = { kind: 'kick', sweep: 0, noise: 0, tone: 1 } as const;
    const clean = renderShot(makeShot({ ...base, drive: 0 }), recipe, RATE);
    const driven = renderShot(makeShot({ ...base, drive: 1 }), recipe, RATE);
    const above = midiToHz(makeShot(base).midi) * 2;
    expect(1 - below(driven, above)).toBeGreaterThan(1 - below(clean, above));
  });

  it('leaves fewer levels when crushed', () => {
    const levels = (crush: number) =>
      new Set(renderShot(makeShot({ kind: 'tom', crush }), recipe, RATE)).size;
    expect(levels(1)).toBeLessThan(levels(0) / 4);
  });
});

describe('shotPeaks', () => {
  it('gives the low and high of every column', () => {
    const peaks = shotPeaks(Float64Array.from([0, 1, -1, 0.5]), 2);
    expect(Array.from(peaks)).toEqual([0, 1, -1, 0.5]);
  });
});
