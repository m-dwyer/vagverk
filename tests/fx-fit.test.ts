import { describe, expect, it } from 'vitest';
import type { FxFitId } from '../src/model/fx-fit.ts';
import { FX_FITS, fitForFx } from '../src/model/fx-fit.ts';
import { isUsable } from '../src/model/randomise.ts';
import type { Recipe } from '../src/model/recipe.ts';
import { makeRecipe, NO_PINS } from '../src/model/recipe.ts';

const recipes = [
  makeRecipe({
    seed: 3,
    midi: 36,
    source: 'saw',
    params: { drive: 0.5, fold: 0.3, reso: 0.5, comb: 0.3, scatter: 0.2, sub: 0.5, tilt: -0.3 },
  }),
  makeRecipe({ seed: 8, midi: 48, source: 'fm', params: { colour: 0.4, ratio: 3, tilt: 0.3 } }),
  makeRecipe({
    seed: 21,
    midi: 36,
    source: 'organ',
    params: { cutoff: 0.4, sub: 0.6, clip: 0.2 },
    macros: { bright: 0.8, dirt: 0.5 },
  }),
];

type Check = (r: Recipe, before: Recipe) => Record<string, [number, number]>;

// Each entry is [actual, expected].
const RULES: Record<FxFitId, Check> = {
  folder: ({ params: p, macros }, { params: was, macros: had }) => ({
    fold: [p.fold, 0],
    clip: [p.clip, 0],
    rectify: [p.rectify, 0],
    bits: [p.bits, 0],
    rate: [p.rate, 0],
    comb: [p.comb, 0],
    scatter: [p.scatter, 0],
    sync: [p.sync, 0],
    stretch: [p.stretch, 0],
    reso: [p.reso, 0],
    drive: [p.drive, Math.min(was.drive, 0.1)],
    cutoff: [p.cutoff, Math.min(was.cutoff, 0.35)],
    tilt: [p.tilt, Math.min(was.tilt, 0)],
    dirt: [macros.dirt, 0],
    bright: [macros.bright, Math.min(had.bright, 0.5)],
  }),
  filter: ({ params: p, macros }, { params: was, macros: had }) => ({
    cutoff: [p.cutoff, 1],
    reso: [p.reso, 0],
    comb: [p.comb, 0],
    tilt: [p.tilt, Math.max(was.tilt, 0.1)],
    bright: [macros.bright, Math.max(had.bright, 0.5)],
  }),
  comb: ({ params: p }, { params: was }) => ({
    cutoff: [p.cutoff, 1],
    reso: [p.reso, 0],
    scatter: [p.scatter, 0],
    tilt: [p.tilt, Math.max(was.tilt, 0.25)],
    sub: [p.sub, Math.min(was.sub, 0.2)],
  }),
  bank: ({ params: p }) => ({ cutoff: [p.cutoff, 1] }),
  sweep: ({ params: p }, { params: was }) => ({
    comb: [p.comb, 0],
    oddEven: [p.oddEven, 0],
    reso: [p.reso, 0],
    cutoff: [p.cutoff, Math.max(was.cutoff, 0.85)],
    tilt: [p.tilt, Math.max(was.tilt, 0.1)],
    scatter: [p.scatter, Math.max(was.scatter, 0.3)],
  }),
  warp: ({ params: p }, { params: was }) => ({
    comb: [p.comb, 0.9],
    combSpacing: [p.combSpacing, 5],
    fold: [p.fold, 0],
    scatter: [p.scatter, 0],
    drive: [p.drive, Math.min(was.drive, 0.15)],
    cutoff: [p.cutoff, Math.min(was.cutoff, 0.6)],
  }),
  space: ({ params: p }, { params: was }) => ({
    sub: [p.sub, 0],
    cutoff: [p.cutoff, Math.min(was.cutoff, 0.7)],
    reso: [p.reso, Math.min(was.reso, 0.3)],
    tilt: [p.tilt, Math.min(was.tilt, 0)],
  }),
};

describe('fitForFx', () => {
  it.each(FX_FITS.map((fit) => fit.id))('follows the %s rules and stays usable', (id) => {
    for (const recipe of recipes) {
      const fitted = fitForFx(recipe, id);
      const checks = RULES[id](fitted, recipe);
      for (const [name, [actual, expected]] of Object.entries(checks)) {
        expect(actual, name).toBe(expected);
      }
      for (const [name, value] of Object.entries(fitted.params)) {
        if (!(name in checks)) {
          expect(value, name).toBe(recipe.params[name as keyof Recipe['params']]);
        }
      }
      expect(fitted).toMatchObject({
        midi: recipe.midi,
        source: recipe.source,
        seed: recipe.seed,
        layers: recipe.layers,
      });
      if (id !== 'bank') expect(fitted.pins).toEqual(recipe.pins);
      expect(isUsable(fitted), `seed ${recipe.seed}`).toBe(true);
    }
  });

  it.each([
    [36, { 1: 0, 2: 1, 3: 2, 6: 3, 12: 4, 22: 5 }],
    [48, { 1: 0, 2: 2, 3: 3, 6: 4, 11: 5, 21: 6, 31: 7 }],
  ])('pins the harmonics nearest the bands at midi %i', (midi, bands) => {
    const places: Record<number, number> = bands;
    const expected = NO_PINS.map((_, i) => {
      const band = places[i + 1];
      return band === undefined ? null : 0.9 * 0.92 ** band;
    });
    expect(fitForFx(makeRecipe({ midi }), 'bank').pins).toEqual(expected);
  });
});
