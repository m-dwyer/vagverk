import { describe, expect, it } from 'vitest';
import type { RandomAmount } from '../src/model/randomise.ts';
import { randomise, toneDistance } from '../src/model/randomise.ts';
import { styleStart } from '../src/model/styles.ts';
import { AMOUNTS, sweep } from './helpers/sweep.ts';

describe('randomise', () => {
  it('is deterministic', () => {
    const input = styleStart('acid', 36);
    for (const amount of AMOUNTS) {
      const options = { amount, style: 'acid', seed: 9, locks: new Set<never>() } as const;
      expect(randomise(input, options)).toEqual(randomise(input, options));
    }
  });

  it('keeps the source when locked', () => {
    const input = styleStart('industrial', 36);
    for (const amount of AMOUNTS) {
      for (let seed = 1; seed <= 5; seed++) {
        const locks = new Set(['source'] as const);
        const out = randomise(input, { amount, style: 'industrial', seed, locks });
        expect(out.source).toBe(input.source);
      }
    }
  });

  it('moves further with wild than with nudge', () => {
    const results = sweep(['acid']);
    const average = (amount: RandomAmount) => {
      const rows = results.filter((r) => r.amount === amount);
      return rows.reduce((sum, r) => sum + toneDistance(r.input, r.output), 0) / rows.length;
    };
    expect(average('nudge')).toBeLessThan(average('wild'));
  });
});
