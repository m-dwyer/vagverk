import { expect, it } from 'vitest';
import { renderLoop } from '../../src/dsp/render.ts';
import { createRng } from '../../src/dsp/rng.ts';
import type { Recipe, SourceKind } from '../../src/model/recipe.ts';
import { makeRecipe, PARAM_IDS, PARAM_SPECS, STANDARD_SOURCES } from '../../src/model/recipe.ts';

const STEPS = 13;
const COMBINATIONS = 400;

export function expectSound(recipe: Recipe, label: string, floor = 0.03): void {
  const { samples, rms } = renderLoop(recipe, 48000);
  expect(
    samples.every((v) => Number.isFinite(v)),
    label,
  ).toBe(true);
  expect(rms, label).toBeGreaterThan(floor);
}

/** Random recipes, every other one a pulse, since two levels are the easiest to flatten. */
function combinations(): Recipe[] {
  const rng = createRng(1);
  return Array.from({ length: COMBINATIONS }, (_, i) => {
    const any = STANDARD_SOURCES[Math.floor(rng() * STANDARD_SOURCES.length)]!;
    const params = Object.fromEntries(
      PARAM_IDS.flatMap((id) => {
        const { min, max } = PARAM_SPECS[id];
        return rng() < 0.5 ? [[id, min + (max - min) * rng()]] : [];
      }),
    );
    return makeRecipe({ source: i % 2 === 0 ? 'pulse' : any, params });
  });
}

export function combinationChecks(part: number, parts: number): void {
  it(`random combinations are never silent, part ${part + 1}`, () => {
    // Both of a pair, so that each part gets its share of pulses.
    const own = combinations().filter((_, i) => Math.floor(i / 2) % parts === part);
    for (const recipe of own) {
      const { source, params } = recipe;
      expectSound(recipe, `${source} ${JSON.stringify(params)}`, 0.02);
    }
  });
}

export function neverSilentChecks(sources: readonly SourceKind[]): void {
  for (const source of sources) {
    it(`${source} is never silent`, () => {
      for (const id of PARAM_IDS) {
        const { min, max } = PARAM_SPECS[id];
        for (let i = 0; i < STEPS; i++) {
          const value = min + ((max - min) * i) / (STEPS - 1);
          expectSound(makeRecipe({ source, params: { [id]: value } }), `${id} ${value}`);
        }
      }
    });
  }
}
