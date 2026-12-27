import { describe, expect, it } from 'vitest';
import { hashRecipe, makeRecipe, NO_PINS } from '../src/model/recipe.ts';
import { FACTORY_PRESETS, STYLE_IDS } from '../src/model/styles.ts';
import type { Table } from '../src/model/table.ts';
import {
  autoEnd,
  hashSound,
  makeTable,
  morphPosition,
  NO_TABLE,
  parseTable,
} from '../src/model/table.ts';

describe('makeTable and parseTable', () => {
  it('clamps and repairs', () => {
    expect(makeTable()).toEqual(NO_TABLE);
    expect(makeTable({ motion: 3, curve: -5 })).toMatchObject({ motion: 1, curve: -1 });
    const bad = { motion: 'x', waves: 5, path: 'loop', curve: Number.NaN, morph: 1, end: {} };
    expect(parseTable(bad)).toEqual(NO_TABLE);
    for (const value of [null, 3, 'table', undefined]) expect(parseTable(value)).toEqual(NO_TABLE);
  });

  it('keeps a valid table through JSON', () => {
    const table = makeTable({
      motion: 0.5,
      end: makeRecipe({ source: 'fm' }),
      waves: 16,
      path: 'return',
      curve: 0.25,
      morph: 'blend',
    });
    expect(parseTable(JSON.parse(JSON.stringify(table)))).toEqual(table);
  });
});

describe('morphPosition', () => {
  const positions = (table: Table) =>
    Array.from({ length: 64 }, (_, i) => morphPosition(i, 64, table));

  it('runs from 0 to motion going forward, evenly without a curve', () => {
    const p = positions(makeTable({ motion: 0.8 }));
    expect(p[0]).toBe(0);
    expect(p[63]).toBeCloseTo(0.8, 12);
    p.forEach((value, i) => {
      expect(value).toBeCloseTo((0.8 * i) / 63, 12);
    });
  });

  it('goes there and back on the return path', () => {
    const p = positions(makeTable({ motion: 0.8, path: 'return' }));
    expect(p[0]).toBe(0);
    expect(p[32]).toBeCloseTo(0.8, 12);
    expect(p[63]!).toBeLessThan(0.05);
  });
});

describe('autoEnd', () => {
  it('changes some params and nothing else', () => {
    for (const style of STYLE_IDS) {
      for (const preset of FACTORY_PRESETS) {
        const recipe = makeRecipe({ ...preset.recipe, pins: NO_PINS.map((_, i) => i / 64) });
        const end = autoEnd(recipe, style);
        expect(end.params, `${preset.name} as ${style}`).not.toEqual(recipe.params);
        expect(end).toMatchObject({
          source: recipe.source,
          seed: recipe.seed,
          midi: recipe.midi,
          layers: recipe.layers,
          pins: recipe.pins,
        });
      }
    }
  });

  it('never sweeps hard sync', () => {
    for (const style of STYLE_IDS) {
      const recipe = makeRecipe({ source: 'sync', params: { sync: 0.2, colour: 0.3 } });
      const { params } = autoEnd(recipe, style);
      expect(params.sync, style).toBe(recipe.params.sync);
      expect(params.colour, style).toBe(recipe.params.colour);
    }
  });
});

describe('hashSound', () => {
  const recipe = makeRecipe();
  const hashOf = (table: Partial<Table>) =>
    hashSound({ recipe, style: 'acid', table: makeTable(table) });

  it('is the recipe hash while still', () => {
    expect(hashOf({ waves: 8 })).toBe(hashRecipe(recipe));
  });

  it('changes with each part of the movement', () => {
    const base = hashOf({ motion: 0.5 });
    expect(base).not.toBe(hashRecipe(recipe));
    const changes: Partial<Table>[] = [
      { motion: 0.6 },
      { waves: 16 },
      { path: 'return' },
      { curve: 0.5 },
      { morph: 'blend' },
      { end: makeRecipe({ source: 'fm' }) },
    ];
    for (const change of changes) {
      expect(hashOf({ motion: 0.5, ...change }), Object.keys(change)[0]).not.toBe(base);
    }
  });
});
