import { describe, expect, it } from 'vitest';
import { renderLoop, renderSpectrum } from '../src/dsp/render.ts';
import type { ParamId, Params } from '../src/model/recipe.ts';
import { makeRecipe } from '../src/model/recipe.ts';

const PEAK = 10 ** (-0.3 / 20);

function samplesOf(params: Partial<Record<ParamId, number>>): Float64Array {
  return renderLoop(makeRecipe({ source: 'saw', params }), 48000).samples;
}

function expectCleanLoop(samples: Float64Array): void {
  expect(samples.every((v) => Number.isFinite(v))).toBe(true);
  const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  expect(Math.abs(mean)).toBeLessThan(1e-6);
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  expect(peak).toBeLessThanOrEqual(PEAK + 1e-9);
  expect(Math.abs(samples[0]!)).toBeLessThan(0.25);
  let largestStep = 0;
  for (let i = 1; i < samples.length; i++) {
    largestStep = Math.max(largestStep, Math.abs(samples[i]! - samples[i - 1]!));
  }
  const wrap = Math.abs(samples[0]! - samples[samples.length - 1]!);
  expect(wrap).toBeLessThanOrEqual(1.05 * largestStep);
}

describe('shaping params', () => {
  for (const id of ['bend', 'sync', 'clip', 'stretch', 'formant'] as const) {
    it(`${id} at 0 is the same as not having it`, () => {
      const recipe = makeRecipe({ source: 'saw' });
      const params: Partial<Record<ParamId, number>> = { ...recipe.params };
      delete params[id];
      const without = renderLoop({ ...recipe, params: params as Params }, 48000).samples;
      expect(samplesOf({ [id]: 0 })).toEqual(without);
    });
  }

  const strong: readonly (readonly [ParamId, number, Partial<Record<ParamId, number>>])[] = [
    ['bend', 0.7, {}],
    ['sync', 0.6, {}],
    ['clip', 0.7, {}],
    ['stretch', 0.6, {}],
    ['formant', 0.8, {}],
    ['formantFreq', 0.9, { formant: 0.8 }],
  ];
  for (const [id, value, others] of strong) {
    it(`${id} changes the tone and keeps a clean loop`, () => {
      const samples = samplesOf({ ...others, [id]: value });
      expect(samples).not.toEqual(samplesOf(others));
      expectCleanLoop(samples);
    });
  }

  it('stretch moves harmonic 2 to round(2^(1 + 0.35·stretch))', () => {
    const recipe = makeRecipe({
      source: 'sine',
      layers: [{ multiple: 2 }],
      params: { stretch: 1 },
    });
    const { re, im } = renderSpectrum(recipe);
    expect(Math.round(2 ** 1.35)).toBe(3);
    expect(Math.hypot(re[3]!, im[3]!)).toBeGreaterThan(0.1);
    expect(Math.hypot(re[2]!, im[2]!)).toBeLessThan(1e-9);
  });

  it('formant raises the harmonics near f1', () => {
    // f1 is about 888 Hz, near harmonic 14 of midi 36.
    const ratio = (formant: number) => {
      const { re, im } = renderSpectrum(makeRecipe({ source: 'saw', params: { formant } }));
      return Math.hypot(re[14]!, im[14]!) / Math.hypot(re[2]!, im[2]!);
    };
    expect(ratio(1)).toBeGreaterThan(5 * ratio(0));
  });
});
