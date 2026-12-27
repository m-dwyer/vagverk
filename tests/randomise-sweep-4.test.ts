import { describe } from 'vitest';
import { STYLE_IDS } from '../src/model/styles.ts';
import { checkSweep } from './helpers/sweep.ts';

describe('randomise sweep 4', () => {
  checkSweep(STYLE_IDS.slice(6, 8));
});
