import { describe, it } from 'vitest';
import { makeRecipe, SOURCE_KINDS } from '../src/model/recipe.ts';
import { combinationChecks, expectSound, neverSilentChecks } from './helpers/never-silent.ts';

describe('every param, part 1', () => {
  neverSilentChecks(SOURCE_KINDS.filter((_, i) => i % 2 === 0));
  combinationChecks(0, 2);
});

describe('a square that shaping would flatten', () => {
  const cases = [
    { fold: 1 / 6 },
    { fold: 1 / 2 },
    { fold: 5 / 6 },
    { rectify: 1 },
    { fold: 1 / 2, drive: 0.5 },
    { fold: 1 / 2, asym: 0.3 },
  ];

  for (const params of cases) {
    it(`still sounds with ${JSON.stringify(params)}`, () => {
      const recipe = makeRecipe({ source: 'pulse', params: { colour: 0, ...params } });
      expectSound(recipe, JSON.stringify(params));
    });
  }
});
