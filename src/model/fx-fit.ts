import { midiToHz } from './pitch.ts';
import type { MacroId, ParamId, Recipe } from './recipe.ts';
import { makeRecipe, PIN_COUNT } from './recipe.ts';

export const FX_FITS = [
  {
    id: 'folder',
    label: 'Filter Folder, Dirtshaper, drive',
    hint: 'A simple wave, so the effect adds the harmonics.',
  },
  { id: 'filter', label: 'Filters', hint: 'Bright and open, so there is plenty to cut.' },
  { id: 'comb', label: 'Comb filter', hint: 'Spiky and full, to make the comb ring.' },
  { id: 'bank', label: 'Filterbank', hint: 'Harmonics placed on the eight fixed bands.' },
  {
    id: 'sweep',
    label: 'Phaser, flanger, chorus',
    hint: 'Dense and even, so the sweep is easy to hear.',
  },
  {
    id: 'warp',
    label: 'Frequency Warper',
    hint: 'Few, well-spaced harmonics that stay clear when shifted.',
  },
  { id: 'space', label: 'Reverb, delay', hint: 'Softer lows and highs, so the tail stays clean.' },
] as const;
export type FxFitId = (typeof FX_FITS)[number]['id'];

type Rule = (current: number) => number;

const to =
  (value: number): Rule =>
  () =>
    value;
const atMost =
  (limit: number): Rule =>
  (current) =>
    Math.min(current, limit);
const atLeast =
  (limit: number): Rule =>
  (current) =>
    Math.max(current, limit);

interface Fit {
  params: Partial<Record<ParamId, Rule>>;
  macros?: Partial<Record<MacroId, Rule>>;
}

const FITS: Record<FxFitId, Fit> = {
  folder: {
    params: {
      fold: to(0),
      clip: to(0),
      rectify: to(0),
      bits: to(0),
      rate: to(0),
      comb: to(0),
      scatter: to(0),
      sync: to(0),
      stretch: to(0),
      reso: to(0),
      drive: atMost(0.1),
      cutoff: atMost(0.35),
      tilt: atMost(0),
    },
    macros: { dirt: to(0), bright: atMost(0.5) },
  },
  filter: {
    params: { cutoff: to(1), reso: to(0), comb: to(0), tilt: atLeast(0.1) },
    macros: { bright: atLeast(0.5) },
  },
  comb: {
    params: {
      cutoff: to(1),
      reso: to(0),
      scatter: to(0),
      tilt: atLeast(0.25),
      sub: atMost(0.2),
    },
  },
  bank: { params: { cutoff: to(1) } },
  sweep: {
    params: {
      comb: to(0),
      oddEven: to(0),
      reso: to(0),
      cutoff: atLeast(0.85),
      tilt: atLeast(0.1),
      scatter: atLeast(0.3),
    },
  },
  warp: {
    params: {
      comb: to(0.9),
      combSpacing: to(5),
      fold: to(0),
      scatter: to(0),
      drive: atMost(0.15),
      cutoff: atMost(0.6),
    },
  },
  space: {
    params: { sub: to(0), cutoff: atMost(0.7), reso: atMost(0.3), tilt: atMost(0) },
  },
};

const BANDS = [90, 121.9, 224.8, 418, 777.4, 1445.8, 2688.6, 4000];

function bankPins(recipe: Recipe): (number | null)[] {
  const hz = midiToHz(recipe.midi);
  const pins = [...recipe.pins];
  const placed = new Set<number>();
  BANDS.forEach((band, i) => {
    const harmonic = Math.round(band / hz);
    // The levels fall with the band, so the first band on a harmonic keeps the higher one.
    if (harmonic < 1 || harmonic > PIN_COUNT || placed.has(harmonic)) return;
    placed.add(harmonic);
    pins[harmonic - 1] = 0.9 * 0.92 ** i;
  });
  return pins;
}

function apply<K extends string>(
  values: Readonly<Record<K, number>>,
  rules: Partial<Record<K, Rule>>,
): Record<K, number> {
  const out: Record<K, number> = { ...values };
  for (const [id, rule] of Object.entries(rules) as [K, Rule][]) out[id] = rule(out[id]);
  return out;
}

export function fitForFx(recipe: Recipe, id: FxFitId): Recipe {
  const { params, macros = {} } = FITS[id];
  return makeRecipe({
    ...recipe,
    params: apply(recipe.params, params),
    macros: apply(recipe.macros, macros),
    pins: id === 'bank' ? bankPins(recipe) : recipe.pins,
  });
}
