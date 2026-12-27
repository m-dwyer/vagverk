import { describe } from 'vitest';
import { STYLE_IDS } from '../src/model/styles.ts';
import { checkSweep } from './helpers/sweep.ts';

describe('randomise sweep 3', () => {
  checkSweep(STYLE_IDS.slice(4, 6));
});
