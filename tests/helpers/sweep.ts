import { beforeAll, expect, it } from 'vitest';
import type { RandomAmount } from '../../src/model/randomise.ts';
import { isUsable, randomise } from '../../src/model/randomise.ts';
import type { Recipe } from '../../src/model/recipe.ts';
import { PARAM_IDS, PARAM_SPECS } from '../../src/model/recipe.ts';
import type { StyleId } from '../../src/model/styles.ts';
import { styleStart } from '../../src/model/styles.ts';

export const AMOUNTS: readonly RandomAmount[] = ['nudge', 'mutate', 'wild'];

export interface SweepResult {
  style: StyleId;
  amount: RandomAmount;
  input: Recipe;
  output: Recipe;
}

export function sweep(styles: readonly StyleId[]): SweepResult[] {
  const results: SweepResult[] = [];
  for (const style of styles) {
    const input = styleStart(style, 43);
    for (const amount of AMOUNTS) {
      for (let seed = 1; seed <= 15; seed++) {
        const output = randomise(input, { amount, style, seed, lockSource: false });
        results.push({ style, amount, input, output });
      }
    }
  }
  return results;
}

export function checkSweep(styles: readonly StyleId[]): void {
  let results: SweepResult[] = [];

  beforeAll(() => {
    results = sweep(styles);
  });

  it('keeps midi and stays usable and in range', () => {
    expect(results).toHaveLength(styles.length * AMOUNTS.length * 15);
    for (const { style, amount, input, output } of results) {
      const label = `${style} ${amount}`;
      expect(output.midi, label).toBe(input.midi);
      expect(isUsable(output), label).toBe(true);
      for (const id of PARAM_IDS) {
        expect(output.params[id], `${label} ${id}`).toBeGreaterThanOrEqual(PARAM_SPECS[id].min);
        expect(output.params[id], `${label} ${id}`).toBeLessThanOrEqual(PARAM_SPECS[id].max);
      }
    }
  });
}
