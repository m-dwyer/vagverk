import { describe, expect, it } from 'vitest';
import type { Spectrum } from '../src/dsp/fft.ts';
import { analyse, fft, ifft, synthesise } from '../src/dsp/fft.ts';
import { renderLoop } from '../src/dsp/render.ts';
import { createRng } from '../src/dsp/rng.ts';
import { renderSource, WORK } from '../src/dsp/sources.ts';
import { makeRecipe, SOURCE_KINDS } from '../src/model/recipe.ts';

const PEAK = 10 ** (-0.3 / 20);
const MATCHED_RMS = 10 ** (-9 / 20);

const STRONG_PARAMS = {
  colour: 0.7,
  ratio: 5,
  asym: 0.5,
  drive: 0.8,
  fold: 0.5,
  rectify: 0.5,
  tilt: 0.3,
  oddEven: 0.4,
  comb: 0.5,
  combSpacing: 4,
  cutoff: 0.7,
  reso: 0.8,
  scatter: 0.6,
  sub: 0.6,
  bits: 0.5,
  rate: 0.4,
};

function maxDifference(a: Float64Array, b: Float64Array): number {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
}

function peakOf(x: Float64Array): number {
  return x.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
}

function randomSpectrum(harmonics: number, seed: number): Spectrum {
  const rng = createRng(seed);
  const re = new Float64Array(harmonics + 1);
  const im = new Float64Array(harmonics + 1);
  for (let k = 1; k <= harmonics; k++) {
    re[k] = rng() - 0.5;
    im[k] = rng() - 0.5;
  }
  return { re, im };
}

function directSum(s: Spectrum, length: number): Float64Array {
  const out = new Float64Array(length);
  for (let n = 0; n < length; n++) {
    for (let k = 1; k < s.re.length; k++) {
      const angle = (2 * Math.PI * k * n) / length;
      out[n] = out[n]! + s.re[k]! * Math.cos(angle) - s.im[k]! * Math.sin(angle);
    }
  }
  return out;
}

function magnitude(x: Float64Array, bin: number): number {
  let re = 0;
  let im = 0;
  for (let n = 0; n < x.length; n++) {
    const angle = (2 * Math.PI * bin * n) / x.length;
    re += x[n]! * Math.cos(angle);
    im -= x[n]! * Math.sin(angle);
  }
  return Math.hypot(re, im);
}

describe('fft', () => {
  it('round-trips through ifft', () => {
    const rng = createRng(1);
    const input = Float64Array.from({ length: 1024 }, () => rng() * 2 - 1);
    const re = input.slice();
    const im = new Float64Array(1024);
    fft(re, im);
    ifft(re, im);
    expect(maxDifference(re, input)).toBeLessThan(1e-9);
    expect(peakOf(im)).toBeLessThan(1e-9);
  });

  it('rejects sizes that are not a power of two', () => {
    expect(() => fft(new Float64Array(1000), new Float64Array(1000))).toThrow(RangeError);
  });
});

describe('analyse and synthesise', () => {
  it('reads a sine as im[1] = -1', () => {
    const sine = Float64Array.from({ length: 1024 }, (_, n) => Math.sin((2 * Math.PI * n) / 1024));
    const { re, im } = analyse(sine, 32);
    expect(re[1]).toBeCloseTo(0, 9);
    expect(im[1]).toBeCloseTo(-1, 9);
    for (let k = 2; k <= 32; k++) {
      expect(Math.hypot(re[k]!, im[k]!)).toBeLessThan(1e-9);
    }
  });

  it('reproduces a band-limited wave', () => {
    const x = directSum(randomSpectrum(20, 2), 512);
    expect(maxDifference(synthesise(analyse(x, 20), 512), x)).toBeLessThan(1e-9);
  });

  it('matches a direct sum on the ifft path', () => {
    const s = randomSpectrum(40, 3);
    expect(maxDifference(synthesise(s, 1024), directSum(s, 1024))).toBeLessThan(1e-9);
  });

  it('repeats the one-cycle shape for several cycles', () => {
    const s = randomSpectrum(10, 4);
    const one = synthesise(s, 100);
    const three = synthesise(s, 300, 3);
    const repeated = Float64Array.from({ length: 300 }, (_, n) => one[n % 100]!);
    expect(maxDifference(three, repeated)).toBeLessThan(1e-9);
  });
});

describe('renderSource', () => {
  for (const kind of SOURCE_KINDS) {
    it(`renders ${kind} normalised and deterministic`, () => {
      for (const colour of [0, 0.5, 1]) {
        const input = { colour, ratio: 2, hz: 65.41, seed: 7 };
        const x = renderSource(kind, input);
        expect(x.length).toBe(WORK);
        expect(x.every((v) => Number.isFinite(v))).toBe(true);
        expect(Math.abs(peakOf(x) - 1)).toBeLessThan(1e-6);
        expect(maxDifference(x, renderSource(kind, input))).toBe(0);
      }
    });
  }

  it('gives different noise for different seeds', () => {
    const input = { colour: 0.5, ratio: 2, hz: 65.41 };
    const a = renderSource('noise', { ...input, seed: 1 });
    const b = renderSource('noise', { ...input, seed: 2 });
    expect(maxDifference(a, b)).toBeGreaterThan(0.01);
  });
});

describe('renderLoop', () => {
  for (const source of SOURCE_KINDS) {
    for (const [label, params] of [
      ['default', {}],
      ['strong', STRONG_PARAMS],
    ] as const) {
      it(`gives a clean loop for ${source} with ${label} params`, () => {
        const { samples, plan } = renderLoop(makeRecipe({ source, params }), 48000);
        expect(samples.length).toBe(plan.length);
        expect(samples.every((v) => Number.isFinite(v))).toBe(true);
        const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
        expect(Math.abs(mean)).toBeLessThan(1e-6);
        expect(peakOf(samples)).toBeLessThanOrEqual(PEAK + 1e-9);
        expect(Math.abs(samples[0]!)).toBeLessThan(0.25);
        let largestStep = 0;
        for (let i = 1; i < samples.length; i++) {
          largestStep = Math.max(largestStep, Math.abs(samples[i]! - samples[i - 1]!));
        }
        const wrap = Math.abs(samples[0]! - samples[samples.length - 1]!);
        expect(wrap).toBeLessThanOrEqual(1.05 * largestStep);
      });
    }
  }

  it('reaches the peak target in peak mode', () => {
    const { peak } = renderLoop(makeRecipe(), 48000, 'peak');
    expect(Math.abs(peak - PEAK)).toBeLessThan(1e-6);
  });

  it('matches RMS, or else stops at the peak target', () => {
    for (const source of SOURCE_KINDS) {
      const { peak, rms } = renderLoop(makeRecipe({ source }), 48000, 'matched');
      const atRms = Math.abs(rms - MATCHED_RMS) < 1e-6;
      const atPeak = Math.abs(peak - PEAK) < 1e-6;
      expect(atRms || atPeak).toBe(true);
    }
  });

  it('keeps the saw fundamental strongest', () => {
    const saw = renderSource('saw', { colour: 0, ratio: 2, hz: 65.41, seed: 1 });
    const { re, im } = analyse(saw, 64);
    for (let k = 2; k <= 64; k++) {
      expect(Math.hypot(re[k]!, im[k]!)).toBeLessThan(Math.hypot(re[1]!, im[1]!));
    }

    const { samples } = renderLoop(makeRecipe({ source: 'saw', midi: 36 }), 48000);
    const fundamental = magnitude(samples, 1);
    for (let bin = 2; bin < samples.length / 2; bin++) {
      expect(magnitude(samples, bin)).toBeLessThan(fundamental);
    }
  });
});
