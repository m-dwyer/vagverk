import type { Layer, ParamId, Recipe, SourceKind } from './recipe.ts';
import { makeLayer, makeRecipe, NO_PINS } from './recipe.ts';
import type { Stack } from './stack.ts';
import { makeStack } from './stack.ts';
import type { Table } from './table.ts';
import { makeTable } from './table.ts';

export const STYLE_IDS = [
  'acid',
  'sub',
  'stab',
  'drone',
  'metallic',
  'vocal',
  'chip',
  'industrial',
] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export interface Style {
  id: StyleId;
  label: string;
  blurb: string;
  midi: number;
  sources: readonly SourceKind[];
  ranges: Partial<Record<ParamId, readonly [number, number]>>;
}

export const STYLES: Record<StyleId, Style> = {
  acid: {
    id: 'acid',
    label: 'Acid',
    blurb: 'Squelchy saws and pulses',
    midi: 36,
    sources: ['saw', 'pulse', 'sync', 'resonant'],
    ranges: {
      colour: [0, 0.5],
      drive: [0.1, 0.6],
      cutoff: [0.45, 0.9],
      reso: [0.3, 1],
      tilt: [-0.2, 0.3],
      bend: [0, 0.5],
      sync: [0, 0.35],
    },
  },
  sub: {
    id: 'sub',
    label: 'Sub',
    blurb: 'Weight below everything',
    midi: 24,
    sources: ['sine', 'triangle', 'pulse'],
    ranges: {
      colour: [0, 0.35],
      drive: [0, 0.35],
      sub: [0.3, 1],
      cutoff: [0.2, 0.5],
      asym: [-0.4, 0.4],
      bend: [-0.3, 0.3],
    },
  },
  stab: {
    id: 'stab',
    label: 'Stab',
    blurb: 'Dense and bright for filters',
    midi: 48,
    sources: ['saw', 'pulse', 'organ', 'sync'],
    ranges: {
      colour: [0.1, 0.8],
      drive: [0, 0.4],
      tilt: [-0.2, 0.4],
      comb: [0, 0.6],
      scatter: [0, 0.5],
      bend: [-0.5, 0.5],
      formant: [0, 0.4],
      formantFreq: [0.3, 0.8],
    },
  },
  drone: {
    id: 'drone',
    label: 'Drone',
    blurb: 'Thick, uneven harmonics',
    midi: 36,
    sources: ['noise', 'organ', 'fm', 'resonant'],
    ranges: {
      colour: [0.1, 0.7],
      ratio: [1, 7],
      scatter: [0.2, 1],
      comb: [0, 0.8],
      fold: [0, 0.4],
      cutoff: [0.4, 1],
      stretch: [0, 0.5],
      bend: [-0.5, 0.5],
      formant: [0, 0.6],
      formantFreq: [0.1, 0.7],
    },
  },
  metallic: {
    id: 'metallic',
    label: 'Metallic',
    blurb: 'Bells, bars and clang',
    midi: 48,
    sources: ['metal', 'fm', 'sync'],
    ranges: {
      colour: [0.2, 1],
      ratio: [2, 11],
      fold: [0, 0.4],
      tilt: [-0.3, 0.4],
      oddEven: [-0.6, 0.6],
      stretch: [0, 0.8],
      sync: [0, 0.5],
    },
  },
  vocal: {
    id: 'vocal',
    label: 'Vocal',
    blurb: 'Vowels and throats',
    midi: 36,
    sources: ['vowel', 'resonant', 'pulse', 'saw'],
    ranges: {
      colour: [0, 1],
      drive: [0, 0.45],
      asym: [-0.4, 0.4],
      tilt: [-0.2, 0.3],
      sub: [0, 0.3],
      formant: [0.2, 0.9],
      formantFreq: [0.1, 0.85],
      bend: [-0.4, 0.4],
    },
  },
  chip: {
    id: 'chip',
    label: 'Chip',
    blurb: 'Stepped, 8-bit and brittle',
    midi: 48,
    sources: ['chip', 'pulse', 'triangle'],
    ranges: {
      colour: [0, 1],
      bits: [0.3, 0.95],
      rate: [0.2, 0.85],
      drive: [0, 0.3],
    },
  },
  industrial: {
    id: 'industrial',
    label: 'Industrial',
    blurb: 'Folded, crushed and angry',
    midi: 36,
    sources: ['saw', 'fm', 'noise', 'metal', 'sync', 'pulse'],
    ranges: {
      colour: [0.1, 0.9],
      ratio: [1, 9],
      drive: [0.3, 1],
      fold: [0.1, 0.8],
      rectify: [0, 0.8],
      bits: [0, 0.7],
      rate: [0, 0.6],
      asym: [-0.6, 0.6],
      sync: [0, 0.7],
      clip: [0, 0.7],
      stretch: [0, 0.4],
    },
  },
};

export interface FactoryPreset {
  name: string;
  style: StyleId;
  recipe: Recipe;
  table: Table;
  stack: Stack;
}

interface PresetExtra {
  layers?: Partial<Layer>[];
  pins?: Record<number, number>;
  table?: Partial<Table>;
  stack?: Partial<Stack>;
}

type PresetEntry = [string, StyleId, SourceKind, Partial<Record<ParamId, number>>, PresetExtra?];

const PRESET_TABLE: readonly PresetEntry[] = [
  ['Silver Box', 'acid', 'saw', { drive: 0.2, cutoff: 0.62, reso: 0.7 }],
  ['Square Acid', 'acid', 'pulse', { colour: 0.08, drive: 0.3, cutoff: 0.6, reso: 0.8 }],
  ['Bite', 'acid', 'resonant', { colour: 0.35, drive: 0.45, tilt: 0.15 }],
  ['Floor', 'sub', 'sine', { drive: 0.12, sub: 0.4 }],
  ['Warm Sub', 'sub', 'triangle', { drive: 0.25, asym: 0.2, sub: 0.5, cutoff: 0.45 }],
  ['Hollow Sub', 'sub', 'pulse', { cutoff: 0.32, sub: 0.6 }],
  ['Dub Organ', 'stab', 'organ', { colour: 0.3, drive: 0.15 }],
  ['Twin Saw', 'stab', 'saw', { colour: 0.55, tilt: 0.1 }],
  ['Brass Edge', 'stab', 'sync', { colour: 0.2, cutoff: 0.8, drive: 0.15 }],
  ['Turbine', 'drone', 'noise', { colour: 0.3, scatter: 0.6, cutoff: 0.7 }],
  ['Slow Iron', 'drone', 'fm', { colour: 0.3, ratio: 3, fold: 0.2, scatter: 0.4 }],
  ['Hall Hum', 'drone', 'organ', { colour: 0.6, scatter: 0.5, drive: 0.2 }],
  ['Rail', 'metallic', 'metal', { ratio: 3, colour: 0.7 }],
  ['Bell Works', 'metallic', 'fm', { colour: 0.35, ratio: 7 }],
  ['Foil', 'metallic', 'metal', { ratio: 7, colour: 0.9, fold: 0.2, tilt: 0.1 }],
  ['Ahh', 'vocal', 'vowel', { colour: 0 }],
  ['Ooh Choir', 'vocal', 'vowel', { colour: 0.9, drive: 0.15 }],
  ['Throat', 'vocal', 'vowel', { colour: 0.5, drive: 0.4, asym: 0.3 }],
  ['Handheld', 'chip', 'chip', { colour: 0, bits: 0.6 }],
  ['Lead 25', 'chip', 'pulse', { colour: 0.53, bits: 0.5, rate: 0.3 }],
  ['Broken Cart', 'chip', 'chip', { colour: 0.7, bits: 0.8, rate: 0.5 }],
  ['Press', 'industrial', 'saw', { drive: 0.7, fold: 0.35 }],
  ['Grinder', 'industrial', 'fm', { colour: 0.5, ratio: 5, drive: 0.6, rectify: 0.4 }],
  ['Slag', 'industrial', 'noise', { colour: 0.6, drive: 0.8, bits: 0.5 }],
  [
    'Wire Acid',
    'acid',
    'saw',
    { bend: 0.35, cutoff: 0.6, reso: 0.75, drive: 0.25 },
    { layers: [{ source: 'pulse', level: 0.4, colour: 0.1, multiple: 2 }] },
  ],
  [
    'Pressure',
    'sub',
    'sine',
    { drive: 0.2, sub: 0.5 },
    { layers: [{ source: 'triangle', level: 0.35, multiple: 2 }], pins: { 3: 0.18 } },
  ],
  [
    'Chord Shell',
    'stab',
    'organ',
    { colour: 0.25, drive: 0.1 },
    {
      layers: [
        { source: 'saw', level: 0.45, multiple: 3 },
        { source: 'saw', level: 0.3, multiple: 5, phase: 0.25 },
      ],
    },
  ],
  [
    'Moor',
    'drone',
    'fm',
    { colour: 0.25, ratio: 2, stretch: 0.25, scatter: 0.5, cutoff: 0.75 },
    { layers: [{ source: 'noise', mode: 'am', level: 0.5, colour: 0.3 }] },
  ],
  [
    'Anvil',
    'metallic',
    'metal',
    { ratio: 4, colour: 0.8, stretch: 0.4 },
    { layers: [{ source: 'sine', mode: 'ring', level: 0.6, multiple: 7 }] },
  ],
  ['Speaker Throat', 'vocal', 'saw', { formant: 0.8, formantFreq: 0.45, drive: 0.15 }],
  [
    'Dust Cart',
    'chip',
    'pulse',
    { colour: 0.3, bits: 0.65, rate: 0.5 },
    { layers: [{ source: 'chip', mode: 'fade', level: 0.4, colour: 0.5 }] },
  ],
  [
    'Shear',
    'industrial',
    'saw',
    { sync: 0.4, clip: 0.5, drive: 0.5 },
    { layers: [{ source: 'fm', mode: 'ring', level: 0.5, colour: 0.4, ratio: 5 }] },
  ],
  [
    'Acid Sweep',
    'acid',
    'saw',
    { drive: 0.25, cutoff: 0.35, reso: 0.8 },
    { table: { motion: 0.9 } },
  ],
  ['Sub Swell', 'sub', 'sine', { drive: 0.1, sub: 0.4, cutoff: 0.4 }, { table: { motion: 0.8 } }],
  [
    'Chord Drift',
    'stab',
    'organ',
    { colour: 0.15, drive: 0.1 },
    { layers: [{ source: 'saw', level: 0.4, multiple: 3 }], table: { motion: 0.7 } },
  ],
  [
    'Fog Bank',
    'drone',
    'noise',
    { colour: 0.35, scatter: 0.6, cutoff: 0.8 },
    { table: { motion: 0.9, path: 'return' } },
  ],
  ['Struck Rail', 'metallic', 'metal', { ratio: 3, colour: 0.9 }, { table: { motion: 0.9 } }],
  ['Aah to Ooh', 'vocal', 'vowel', { colour: 0 }, { table: { motion: 1 } }],
  ['Boot Sequence', 'chip', 'chip', { colour: 0, bits: 0.4 }, { table: { motion: 1, waves: 16 } }],
  ['Meltdown', 'industrial', 'saw', { drive: 0.4, fold: 0.15 }, { table: { motion: 1 } }],
  [
    'Stacked Acid',
    'acid',
    'saw',
    { drive: 0.2, cutoff: 0.6, reso: 0.6 },
    { stack: { thick: 0.6 } },
  ],
  [
    'Wide Floor',
    'sub',
    'triangle',
    { drive: 0.2, sub: 0.4, cutoff: 0.45 },
    { stack: { thick: 0.25, detune: 0.15, width: 0.4 } },
  ],
  [
    'Dub Chord',
    'stab',
    'saw',
    { cutoff: 0.55, drive: 0.15 },
    { stack: { chord: 'min7', thick: 0.35 } },
  ],
  [
    'Long Night',
    'drone',
    'organ',
    { colour: 0.5, scatter: 0.4, cutoff: 0.7 },
    { table: { motion: 0.8 }, stack: { thick: 0.5, seconds: 8, wander: 0.6 } },
  ],
  [
    'Glass Fifths',
    'metallic',
    'metal',
    { ratio: 3, colour: 0.6, cutoff: 0.8 },
    { stack: { chord: 'fifth', thick: 0.4, seconds: 4, wander: 0.3 } },
  ],
  [
    'Choir Pad',
    'vocal',
    'vowel',
    { colour: 0.1 },
    { table: { motion: 0.6 }, stack: { thick: 0.7, seconds: 4, wander: 0.3 } },
  ],
  [
    'Arcade Chord',
    'chip',
    'pulse',
    { colour: 0.2, bits: 0.5 },
    { stack: { chord: 'major', thick: 0.15, seconds: 1 } },
  ],
  [
    'Hoover',
    'industrial',
    'pulse',
    { colour: 0.4, drive: 0.35, bend: 0.2 },
    { table: { motion: 0.5 }, stack: { thick: 1, detune: 0.8, sweeps: 2 } },
  ],
];

export const FACTORY_PRESETS: readonly FactoryPreset[] = PRESET_TABLE.map(
  ([name, style, source, params, extra], index) => ({
    name,
    style,
    recipe: makeRecipe({
      seed: index + 1,
      midi: STYLES[style].midi,
      source,
      params,
      layers: (extra?.layers ?? []).map(makeLayer),
      pins: NO_PINS.map((_, i) => extra?.pins?.[i + 1] ?? null),
    }),
    table: makeTable(extra?.table),
    stack: makeStack(extra?.stack),
  }),
);

export function styleStart(style: StyleId, midi: number): Recipe {
  const preset = FACTORY_PRESETS.find((p) => p.style === style)!;
  return makeRecipe({ ...preset.recipe, midi });
}
