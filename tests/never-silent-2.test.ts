import { describe } from 'vitest';
import { SOURCE_KINDS } from '../src/model/recipe.ts';
import { combinationChecks, neverSilentChecks } from './helpers/never-silent.ts';

describe('every param, part 2', () => {
  neverSilentChecks(SOURCE_KINDS.filter((_, i) => i % 2 === 1));
  combinationChecks(1, 2);
});
