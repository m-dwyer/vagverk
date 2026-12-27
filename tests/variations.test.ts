import { describe, expect, it } from 'vitest';
import type { RandomOptions } from '../src/model/randomise.ts';
import { isUsable, variations } from '../src/model/randomise.ts';
import { hashRecipe } from '../src/model/recipe.ts';
import { styleStart } from '../src/model/styles.ts';

const input = styleStart('acid', 43);
const options: RandomOptions = { amount: 'mutate', style: 'acid', seed: 5, locks: new Set() };

describe('variations', () => {
  const first = [...variations(input, options, 12)];

  it('yields the requested number and is deterministic', () => {
    expect(first).toHaveLength(12);
    expect([...variations(input, options, 12)]).toEqual(first);
  });

  it('yields usable, distinct recipes at the same pitch', () => {
    for (const recipe of first) {
      expect(isUsable(recipe)).toBe(true);
      expect(recipe.midi).toBe(43);
    }
    expect(new Set(first.map(hashRecipe)).size).toBe(12);
  });
});
