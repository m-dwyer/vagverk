import { describe, expect, it } from 'vitest';
import type { Tone } from '../src/dsp/render.ts';
import { renderTone } from '../src/dsp/render.ts';
import { hashRecipe, makeRecipe, NO_PINS, parseRecipe } from '../src/model/recipe.ts';

function magnitude({ spectrum }: Tone, k: number): number {
  return Math.hypot(spectrum.re[k]!, spectrum.im[k]!);
}

function pinned(harmonic: number, value: number) {
  return NO_PINS.map((_, i) => (i === harmonic - 1 ? value : null));
}

describe('pins', () => {
  it('sets a harmonic relative to the reference', () => {
    const tone = renderTone(makeRecipe({ source: 'sine', pins: pinned(5, 0.5) }));
    expect(tone.reference).toBeCloseTo(magnitude(tone, 1), 9);
    expect(magnitude(tone, 5)).toBeCloseTo(0.5 * magnitude(tone, 1), 9);
  });

  it('removes harmonic 1 and leaves the others alone', () => {
    const before = renderTone(makeRecipe({ source: 'saw' }));
    const after = renderTone(makeRecipe({ source: 'saw', pins: pinned(1, 0) }));
    expect(magnitude(after, 1)).toBeLessThan(1e-9);
    expect(after.reference).toBeCloseTo(before.reference, 9);
    for (let k = 2; k <= 32; k++) {
      expect(magnitude(after, k)).toBeCloseTo(magnitude(before, k), 9);
    }
  });

  it('survives makeRecipe and parseRecipe, and clearing restores the hash', () => {
    const recipe = makeRecipe({ pins: pinned(3, 0.25) });
    expect(makeRecipe(recipe).pins).toEqual(recipe.pins);
    expect(parseRecipe(JSON.parse(JSON.stringify(recipe)))?.pins).toEqual(recipe.pins);
    expect(hashRecipe(recipe)).not.toBe(hashRecipe(makeRecipe()));
    expect(hashRecipe(makeRecipe({ ...recipe, pins: NO_PINS }))).toBe(hashRecipe(makeRecipe()));
  });
});
