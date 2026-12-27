import { describe, expect, it } from 'vitest';
import { renderLoop, renderSpectrum } from '../src/dsp/render.ts';
import { LAYER_MODES, MAX_LAYERS, makeRecipe, parseRecipe } from '../src/model/recipe.ts';

const PEAK = 10 ** (-0.3 / 20);

function samplesOf(recipe: ReturnType<typeof makeRecipe>): Float64Array {
  return renderLoop(recipe, 48000).samples;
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

describe('layers', () => {
  const plain = samplesOf(makeRecipe({ source: 'saw' }));

  it('changes nothing when off or at level 0', () => {
    for (const layer of [{ on: false }, { level: 0 }]) {
      expect(samplesOf(makeRecipe({ source: 'saw', layers: [layer] }))).toEqual(plain);
    }
  });

  for (const mode of LAYER_MODES) {
    it(`changes the output cleanly in ${mode} mode`, () => {
      const layers = [{ mode, level: 0.6, multiple: 3 }];
      const samples = samplesOf(makeRecipe({ source: 'saw', layers }));
      expect(samples).not.toEqual(plain);
      expectCleanLoop(samples);
    });
  }

  it('puts a sine layer at multiple 3 on harmonic 3 only', () => {
    const recipe = makeRecipe({ source: 'sine', layers: [{ multiple: 3 }] });
    const { re, im } = renderSpectrum(recipe);
    for (let k = 1; k < re.length; k++) {
      const magnitude = Math.hypot(re[k]!, im[k]!);
      if (k === 1 || k === 3) expect(magnitude).toBeGreaterThan(0.1);
      else expect(magnitude).toBeLessThan(1e-9);
    }
  });

  it('keeps at most MAX_LAYERS', () => {
    const recipe = makeRecipe({ layers: Array.from({ length: MAX_LAYERS + 2 }, () => ({})) });
    expect(recipe.layers).toHaveLength(MAX_LAYERS);
  });

  it('drops bad layers from JSON', () => {
    const layers = [null, 3, { source: 'square' }, {}, { source: 'fm', mode: 'x' }];
    const parsed = parseRecipe({ ...makeRecipe(), layers });
    expect(parsed?.layers).toEqual(makeRecipe({ layers: [{ source: 'fm' }] }).layers);
  });
});
