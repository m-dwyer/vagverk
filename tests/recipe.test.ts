import { describe, expect, it } from 'vitest';
import {
  hashRecipe,
  MACRO_DEFAULTS,
  MACRO_IDS,
  makeRecipe,
  PARAM_IDS,
  PARAM_SPECS,
  parseLocks,
  parseRecipe,
  resolveParams,
} from '../src/model/recipe.ts';

describe('makeRecipe', () => {
  it('fills defaults', () => {
    const recipe = makeRecipe();
    expect(recipe).toMatchObject({ version: 1, seed: 1, midi: 36, source: 'saw' });
    expect(recipe.macros).toEqual(MACRO_DEFAULTS);
    for (const id of PARAM_IDS) expect(recipe.params[id]).toBe(PARAM_SPECS[id].default);
  });

  it('clamps and rounds', () => {
    const recipe = makeRecipe({
      seed: -1,
      midi: 200,
      params: { ratio: 3.6, combSpacing: 99, drive: -2 },
      macros: { bright: 5 },
    });
    expect(recipe.seed).toBe(0xffffffff);
    expect(recipe.midi).toBe(84);
    expect(recipe.params.ratio).toBe(4);
    expect(recipe.params.combSpacing).toBe(16);
    expect(recipe.params.drive).toBe(0);
    expect(recipe.macros.bright).toBe(1);
    expect(makeRecipe({ midi: 1 }).midi).toBe(12);
    expect(makeRecipe({ midi: 40.4 }).midi).toBe(40);
  });
});

describe('parseRecipe', () => {
  it('rejects invalid input', () => {
    expect(parseRecipe(null)).toBeNull();
    expect(parseRecipe({ ...makeRecipe(), version: 2 })).toBeNull();
    expect(parseRecipe({ ...makeRecipe(), source: 'square' })).toBeNull();
    expect(parseRecipe({ ...makeRecipe(), midi: Number.NaN })).toBeNull();
  });

  it('repairs bad params and drops unknown keys', () => {
    const parsed = parseRecipe({
      ...makeRecipe(),
      params: { drive: 'x', fold: Number.NaN, ratio: 100, extra: 1 },
      macros: undefined,
      extra: true,
    });
    expect(parsed).toEqual(makeRecipe({ params: { ratio: 16 } }));
  });
});

describe('hashRecipe', () => {
  const base = makeRecipe();
  const hash = hashRecipe(base);

  it('is stable and 4 uppercase hex characters', () => {
    expect(hash).toMatch(/^[0-9A-F]{4}$/);
    expect(hashRecipe(makeRecipe())).toBe(hash);
  });

  it('changes when any one param or macro changes', () => {
    for (const id of PARAM_IDS) {
      const spec = PARAM_SPECS[id];
      const value = spec.default === spec.max ? spec.min : spec.max;
      expect(hashRecipe(makeRecipe({ params: { [id]: value } })), id).not.toBe(hash);
    }
    for (const id of MACRO_IDS) {
      expect(hashRecipe(makeRecipe({ macros: { [id]: 0.75 } })), id).not.toBe(hash);
    }
  });

  it('changes with any layer field or pin', () => {
    const layered = hashRecipe(makeRecipe({ layers: [{}] }));
    expect(layered).not.toBe(hash);
    const changes = [
      { on: false },
      { source: 'fm' },
      { mode: 'ring' },
      { level: 0.7 },
      { colour: 0.3 },
      { ratio: 5 },
      { multiple: 3 },
      { phase: 0.25 },
    ] as const;
    for (const change of changes) {
      const changed = hashRecipe(makeRecipe({ layers: [change] }));
      expect(changed, Object.keys(change)[0]).not.toBe(layered);
    }
    expect(hashRecipe(makeRecipe({ pins: [0.5] }))).not.toBe(hash);
  });
});

describe('parseLocks', () => {
  it('keeps unique known ids in LOCK_IDS order', () => {
    expect(parseLocks(['drive', 'nope', 'source', 'drive', 4])).toEqual(['source', 'drive']);
  });

  it('gives an empty list for anything else', () => {
    for (const value of [undefined, null, 'drive', { drive: true }]) {
      expect(parseLocks(value)).toEqual([]);
    }
  });
});

describe('resolveParams', () => {
  it('equals params when macros are at defaults', () => {
    const recipe = makeRecipe({ params: { colour: 0.3, fold: 0.2, cutoff: 0.6 } });
    expect(resolveParams(recipe)).toEqual(recipe.params);
  });

  it('stays in range at macro extremes', () => {
    for (const macro of [0, 1]) {
      for (const edge of ['min', 'max'] as const) {
        const params = Object.fromEntries(PARAM_IDS.map((id) => [id, PARAM_SPECS[id][edge]]));
        const macros = { bright: macro, dirt: macro, body: macro, twist: macro };
        const resolved = resolveParams(makeRecipe({ params, macros }));
        for (const id of PARAM_IDS) {
          expect(resolved[id]).toBeGreaterThanOrEqual(PARAM_SPECS[id].min);
          expect(resolved[id]).toBeLessThanOrEqual(PARAM_SPECS[id].max);
        }
      }
    }
  });
});
