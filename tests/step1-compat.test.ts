import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderLoop } from '../src/dsp/render.ts';
import { fileStem } from '../src/export/naming.ts';
import { parseRecipe } from '../src/model/recipe.ts';

interface Entry {
  name: string;
  recipe: unknown;
  stem: string;
  length: number;
  digest: number;
  probe: number[];
}

const entries = JSON.parse(
  readFileSync(new URL('./fixtures/step1.json', import.meta.url), 'utf8'),
) as Entry[];

describe('step 1 recipes', () => {
  it('has reference entries', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  for (const entry of entries) {
    it(`renders ${entry.name} as before`, () => {
      const recipe = parseRecipe(entry.recipe);
      expect(recipe).not.toBeNull();
      if (!recipe) return;
      const { samples } = renderLoop(recipe, 48000);
      expect(samples.length).toBe(entry.length);
      const digest = samples.reduce((sum, v, i) => sum + v * Math.sin(i + 1), 0);
      expect(Math.abs(digest - entry.digest)).toBeLessThan(1e-8);
      [5, 100, 300].forEach((index, i) => {
        const value = samples[index % samples.length]!;
        expect(Math.abs(value - entry.probe[i]!)).toBeLessThan(1e-8);
      });
      expect(fileStem(recipe)).toBe(entry.stem);
    });
  }
});
