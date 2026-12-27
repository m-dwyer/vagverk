import { decodeCycles } from '../dsp/cycles.ts';
import type { ParamId, Recipe, SourceKind } from './recipe.ts';
import { canonicalRecipe, hashRecipe, hashText, makeRecipe, parseRecipe } from './recipe.ts';
import type { Stack } from './stack.ts';
import { isStacked } from './stack.ts';
import type { StyleId } from './styles.ts';

export const WAVE_COUNTS = [4, 8, 16, 32, 64] as const;
export type WaveCount = (typeof WAVE_COUNTS)[number];
export const PATHS = ['forward', 'return'] as const;
export type Path = (typeof PATHS)[number];
export const MORPHS = ['sweep', 'blend'] as const;
export type Morph = (typeof MORPHS)[number];

export interface Table {
  /** How far the sound travels towards the end sound; 0 is no movement. */
  readonly motion: number;
  /** null means the automatic end sound. */
  readonly end: Recipe | null;
  readonly waves: WaveCount;
  readonly path: Path;
  readonly curve: number;
  readonly morph: Morph;
}

export const NO_TABLE: Table = {
  motion: 0,
  end: null,
  waves: 64,
  path: 'forward',
  curve: 0,
  morph: 'sweep',
};

type Moves = Partial<Record<ParamId, readonly [number, number]>>;

// Kept here, not in styles.ts, so the two modules do not import each other at load time.
const MOVES: Record<StyleId, Moves> = {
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
  industrial: {
    fold: [0.1, 0.85],
    drive: [0.3, 0.95],
    rectify: [0, 0.6],
    clip: [0, 0.5],
  },
};

// These replace the style's moves: a square wave does not change under its distortions, and a
// narrower one dips.
const SOURCE_MOVES: Partial<Record<StyleId, Partial<Record<SourceKind, Moves>>>> = {
  industrial: { pulse: { colour: [0.05, 0.7], cutoff: [0.35, 0.9], reso: [0.1, 0.7] } },
};

function clampOr(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function makeTable(partial: Partial<Table> = {}): Table {
  return {
    motion: clampOr(partial.motion, 0, 1, NO_TABLE.motion),
    end: partial.end ? makeRecipe(partial.end) : null,
    waves: WAVE_COUNTS.find((count) => count === partial.waves) ?? NO_TABLE.waves,
    path: PATHS.find((path) => path === partial.path) ?? NO_TABLE.path,
    curve: clampOr(partial.curve, -1, 1, NO_TABLE.curve),
    morph: MORPHS.find((morph) => morph === partial.morph) ?? NO_TABLE.morph,
  };
}

export function parseTable(value: unknown): Table {
  if (typeof value !== 'object' || value === null) return NO_TABLE;
  const fields = value as Record<string, unknown>;
  // makeTable replaces every other field that is not valid.
  return makeTable({ ...(fields as Partial<Table>), end: parseRecipe(fields.end) });
}

export function isMoving(table: Table): boolean {
  return table.motion > 0;
}

/** Each of the style's moving params heads for whichever end of its range is farther away. */
export function autoEnd(recipe: Recipe, style: StyleId): Recipe {
  const params: Record<ParamId, number> = { ...recipe.params };
  // Several own cycles are already a journey, so the movement just travels through them.
  if (recipe.source === 'own' && recipe.own !== null && decodeCycles(recipe.own)!.count > 1) {
    params.colour = params.colour > 0.5 ? 0 : 1;
    return makeRecipe({ ...recipe, params });
  }
  const moves = SOURCE_MOVES[style]?.[recipe.source] ?? MOVES[style];
  for (const [id, [low, high]] of Object.entries(moves) as [ParamId, [number, number]][]) {
    // Hard-sync sweeps move high harmonics faster than neighbouring waves can stay in phase, so
    // gliding between them dips. So neither the sync param nor a sync source's colour (its sync
    // amount) moves by itself; people can still set such an end themselves.
    if (id === 'colour' && recipe.source === 'sync') continue;
    params[id] = Math.abs(high - params[id]) >= Math.abs(low - params[id]) ? high : low;
  }
  return makeRecipe({ ...recipe, params });
}

export function endSound(recipe: Recipe, style: StyleId, table: Table): Recipe {
  return table.end ? makeRecipe({ ...table.end, midi: recipe.midi }) : autoEnd(recipe, style);
}

/** How far wave `index` of `count` is from the start sound towards the end sound. */
export function morphPosition(index: number, count: number, table: Table): number {
  let u = 0;
  if (table.path === 'return') u = 1 - Math.abs((2 * index) / count - 1);
  else if (count > 1) u = index / (count - 1);
  return table.motion * u ** (4 ** table.curve);
}

export interface Sound {
  readonly recipe: Recipe;
  readonly style: StyleId;
  readonly table: Table;
  readonly stack?: Stack;
}

function stackHashPart(stack: Stack | undefined): string {
  if (!stack || !isStacked(stack)) return '';
  const { thick, chord, voices, detune, width, wander, seconds, sweeps } = stack;
  const fields = [
    thick.toFixed(4),
    chord,
    voices,
    detune.toFixed(4),
    width.toFixed(4),
    wander.toFixed(4),
    seconds,
    sweeps,
  ];
  return `|K${fields.join(',')}`;
}

export function hashSound(sound: Sound): string {
  const { recipe, style, table } = sound;
  const stacked = stackHashPart(sound.stack);
  if (!isMoving(table)) {
    return stacked ? hashText(`${canonicalRecipe(recipe)}${stacked}`) : hashRecipe(recipe);
  }
  const { waves, path, curve, morph, motion } = table;
  const movement = [waves, path, curve.toFixed(4), morph, motion.toFixed(4)].join(',');
  const end = canonicalRecipe(endSound(recipe, style, table));
  return hashText(`${canonicalRecipe(recipe)}|T${movement}|E${end}${stacked}`);
}
