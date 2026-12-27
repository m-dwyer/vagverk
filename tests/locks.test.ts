import { describe, expect, it } from 'vitest';
import { randomise } from '../src/model/randomise.ts';
import type { LockId, Recipe } from '../src/model/recipe.ts';
import { MAX_LAYERS, makeLayer, makeRecipe, NO_PINS } from '../src/model/recipe.ts';
import { AMOUNTS } from './helpers/sweep.ts';

const input = makeRecipe({
  source: 'saw',
  params: { drive: 0.4, cutoff: 0.6, colour: 0.3 },
  layers: [makeLayer({ source: 'pulse', level: 0.4 }), makeLayer({ multiple: 3 })],
  pins: NO_PINS.map((_, i) => (i === 0 ? 1 : i === 2 ? 0.4 : i === 6 ? 0.2 : null)),
});

const LOCKED: readonly [LockId, (recipe: Recipe) => unknown][] = [
  ['source', (r) => r.source],
  ['layers', (r) => r.layers],
  ['pins', (r) => r.pins],
  ['drive', (r) => r.params.drive],
  ['cutoff', (r) => r.params.cutoff],
  ['colour', (r) => r.params.colour],
];

function outputs(locks: ReadonlySet<LockId>, amount: (typeof AMOUNTS)[number]): Recipe[] {
  return [1, 2, 3, 4, 5, 6].map((seed) =>
    randomise(input, { amount, style: 'industrial', seed, locks }),
  );
}

describe('locks', () => {
  it.each(LOCKED)('keeps %s when locked', (lock, read) => {
    for (const amount of AMOUNTS) {
      for (const out of outputs(new Set([lock]), amount)) {
        expect(read(out), amount).toEqual(read(input));
      }
    }
  });

  it('clears pins in wild without the pins lock', () => {
    for (const out of outputs(new Set(), 'wild')) expect(out.pins).toEqual(NO_PINS);
  });

  it('never exceeds the layer limit', () => {
    for (const amount of AMOUNTS) {
      for (const out of outputs(new Set(), amount)) {
        expect(out.layers.length).toBeLessThanOrEqual(MAX_LAYERS);
      }
    }
  });
});
