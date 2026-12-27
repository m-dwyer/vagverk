import { describe, expect, it } from 'vitest';
import { alignedPhase, renderLoop, renderSpectrum } from '../src/dsp/render.ts';
import type { SourceKind } from '../src/model/recipe.ts';
import {
  LAYER_MODES,
  MAX_LAYERS,
  makeLayer,
  makeRecipe,
  parseRecipe,
  SOURCE_KINDS,
} from '../src/model/recipe.ts';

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

function harmonics(recipe: ReturnType<typeof makeRecipe>): number[] {
  const { re, im } = renderSpectrum(recipe);
  return Array.from(re, (value, k) => Math.hypot(value, im[k]!));
}

function fundamentalShare(recipe: ReturnType<typeof makeRecipe>): number {
  const magnitudes = harmonics(recipe);
  return magnitudes[1]! ** 2 / magnitudes.reduce((sum, m) => sum + m * m, 0);
}

function withAlignedLayer(base: SourceKind, source: SourceKind) {
  const recipe = makeRecipe({ source: base });
  const layer = makeLayer({ source, level: 0.5 });
  return makeRecipe({ ...recipe, layers: [{ ...layer, phase: alignedPhase(recipe, layer) }] });
}

describe('alignedPhase', () => {
  const saw = harmonics(makeRecipe({ source: 'saw' }));

  it('is needed because a pulse at phase 0 cancels the saw fundamental', () => {
    const layers = [{ source: 'pulse', level: 0.5, phase: 0 }] as const;
    const h = harmonics(makeRecipe({ source: 'saw', layers }));
    expect(h[1]!).toBeLessThan(0.01 * h[2]!);
  });

  it('makes a pulse layer reinforce the saw fundamental', () => {
    const h = harmonics(withAlignedLayer('saw', 'pulse'));
    expect(h[1]!).toBeGreaterThan(h[2]!);
    expect(h[1]! / h[2]!).toBeGreaterThan(saw[1]! / saw[2]!);
  });

  for (const base of SOURCE_KINDS) {
    it(`keeps the ${base} fundamental with any layer source`, () => {
      const alone = fundamentalShare(makeRecipe({ source: base }));
      for (const source of SOURCE_KINDS) {
        const share = fundamentalShare(withAlignedLayer(base, source));
        expect(share, `${base} + ${source}`).toBeGreaterThanOrEqual(alone / 2);
      }
    });
  }
});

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
