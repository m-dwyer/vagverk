import { describe, expect, it } from 'vitest';
import { randomise, toneDistance } from '../src/model/randomise.ts';
import type { ParamId } from '../src/model/recipe.ts';
import { hashRecipe, makeRecipe, NO_PINS, SOURCE_KINDS } from '../src/model/recipe.ts';
import type { StyleId } from '../src/model/styles.ts';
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

describe('autoEnd for an industrial pulse', () => {
  const hoover = FACTORY_PRESETS.find((preset) => preset.name === 'Hoover')!;

  it('sounds different from the start', () => {
    const random = Array.from({ length: 24 }, (_, seed) =>
      randomise(hoover.recipe, {
        amount: 'wild',
        style: 'industrial',
        seed,
        locks: new Set(['source']),
      }),
    );
    for (const [i, recipe] of [hoover.recipe, ...random].entries()) {
      expect(recipe.source).toBe('pulse');
      const end = autoEnd(recipe, 'industrial');
      expect(toneDistance(recipe, end), `sound ${i}`).toBeGreaterThan(0.05);
    }
  });

  // The moves of each style alone, as they were before any pair had its own.
  const plain: Record<StyleId, Partial<Record<ParamId, readonly [number, number]>>> = {
    acid: { cutoff: [0.3, 0.95], reso: [0.4, 0.95], drive: [0.1, 0.6], colour: [0, 0.4] },
    sub: { drive: [0, 0.55], asym: [-0.3, 0.5], cutoff: [0.25, 0.6], fold: [0, 0.25] },
    stab: { colour: [0.05, 0.9], comb: [0, 0.7], tilt: [-0.25, 0.35], bend: [-0.3, 0.4] },
    drone: {
      formant: [0.1, 0.7],
      formantFreq: [0.1, 0.85],
      stretch: [0, 0.35],
      colour: [0.1, 0.7],
      fold: [0, 0.35],
    },
    metallic: { colour: [0.1, 0.95], stretch: [0, 0.6], fold: [0, 0.4], oddEven: [-0.5, 0.5] },
    vocal: { colour: [0, 1], formantFreq: [0.15, 0.8], drive: [0, 0.35] },
    chip: { colour: [0, 0.9], bits: [0.35, 0.85], rate: [0.1, 0.65] },
    industrial: { fold: [0.1, 0.85], drive: [0.3, 0.95], rectify: [0, 0.6], clip: [0, 0.5] },
  };

  it('leaves every other style and source as they were', () => {
    for (const style of STYLE_IDS) {
      for (const source of SOURCE_KINDS) {
        if (style === 'industrial' && source === 'pulse') continue;
        const recipe = makeRecipe({ source, params: hoover.recipe.params });
        const params = { ...recipe.params };
        const moves = Object.entries(plain[style]) as [ParamId, readonly [number, number]][];
        for (const [id, [low, high]] of moves) {
          if (id === 'colour' && source === 'sync') continue;
          params[id] = Math.abs(high - params[id]) >= Math.abs(low - params[id]) ? high : low;
        }
        expect(autoEnd(recipe, style), `${style} ${source}`).toEqual(
          makeRecipe({ ...recipe, params }),
        );
      }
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
