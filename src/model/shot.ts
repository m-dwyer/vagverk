import { createRng, mixSeed } from '../dsp/rng.ts';
import type { RandomAmount } from './randomise.ts';
import type { Recipe } from './recipe.ts';
import { canonicalRecipe, hashText } from './recipe.ts';

export const SHOT_KINDS = ['kick', 'tom', 'snare', 'clap', 'hat', 'zap', 'perc', 'noise'] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];
export type ShotBody = 'sine' | 'sound';

export const SHOT_PARAMS = ['sweep', 'snap', 'decay', 'tone', 'noise', 'drive', 'crush'] as const;
export type ShotParam = (typeof SHOT_PARAMS)[number];

export const SHOT_MIDI_MIN = 24;
export const SHOT_MIDI_MAX = 84;

export interface Shot extends Readonly<Record<ShotParam, number>> {
  readonly version: 1;
  readonly seed: number;
  readonly kind: ShotKind;
  readonly midi: number;
  readonly body: ShotBody;
}

type Values = Record<ShotParam, number> & { midi: number };

function values(
  midi: number,
  sweep: number,
  snap: number,
  decay: number,
  tone: number,
  noise: number,
  drive: number,
  crush: number,
): Values {
  return { midi, sweep, snap, decay, tone, noise, drive, crush };
}

export const SHOT_DEFAULTS: Record<ShotKind, Partial<Shot>> = {
  kick: values(31, 0.7, 0.7, 0.45, 0.5, 0.12, 0.35, 0),
  tom: values(43, 0.35, 0.5, 0.4, 0.5, 0.08, 0.2, 0),
  snare: values(50, 0.4, 0.7, 0.35, 0.5, 0.6, 0.3, 0),
  clap: values(60, 0, 0.6, 0.38, 0.45, 0.8, 0.35, 0),
  hat: values(60, 0, 0.5, 0.2, 0.55, 0.35, 0.1, 0),
  zap: values(36, 0.75, 0.5, 0.3, 0.8, 0.02, 0.25, 0),
  perc: values(60, 0.2, 0.8, 0.25, 0.6, 0.1, 0.3, 0),
  noise: values(60, 0.4, 0.3, 0.5, 0.5, 0.7, 0.15, 0),
};

export type ShotRanges = Readonly<Record<ShotParam | 'midi', readonly [number, number]>>;

export const SHOT_RANGES: Record<ShotKind, ShotRanges> = {
  kick: {
    midi: [24, 36],
    sweep: [0.45, 0.9],
    snap: [0.4, 0.95],
    decay: [0.25, 0.75],
    tone: [0.2, 0.8],
    noise: [0.02, 0.35],
    drive: [0, 0.7],
    crush: [0, 0.25],
  },
  tom: {
    midi: [36, 55],
    sweep: [0.15, 0.6],
    snap: [0.25, 0.8],
    decay: [0.2, 0.65],
    tone: [0.2, 0.8],
    noise: [0, 0.3],
    drive: [0, 0.6],
    crush: [0, 0.3],
  },
  snare: {
    midi: [45, 60],
    sweep: [0.15, 0.7],
    snap: [0.4, 0.9],
    decay: [0.2, 0.55],
    tone: [0.25, 0.8],
    noise: [0.35, 0.8],
    drive: [0, 0.6],
    crush: [0, 0.35],
  },
  clap: {
    midi: [60, 60],
    sweep: [0, 0.3],
    snap: [0.2, 0.9],
    decay: [0.2, 0.6],
    tone: [0.2, 0.75],
    noise: [0.45, 1],
    drive: [0, 0.65],
    crush: [0, 0.35],
  },
  hat: {
    midi: [55, 72],
    sweep: [0, 0.3],
    snap: [0.2, 0.8],
    decay: [0.05, 0.5],
    tone: [0.25, 0.9],
    noise: [0.1, 0.75],
    drive: [0, 0.45],
    crush: [0, 0.35],
  },
  zap: {
    midi: [24, 60],
    sweep: [0.55, 1],
    snap: [0.25, 0.85],
    decay: [0.1, 0.5],
    tone: [0.4, 1],
    noise: [0, 0.2],
    drive: [0, 0.6],
    crush: [0, 0.5],
  },
  perc: {
    midi: [48, 72],
    sweep: [0, 0.5],
    snap: [0.4, 1],
    decay: [0.08, 0.45],
    tone: [0.3, 0.9],
    noise: [0, 0.4],
    drive: [0, 0.6],
    crush: [0, 0.4],
  },
  noise: {
    midi: [60, 60],
    sweep: [0, 0.9],
    snap: [0, 0.8],
    decay: [0.2, 0.9],
    tone: [0.1, 0.9],
    noise: [0.2, 1],
    drive: [0, 0.5],
    crush: [0, 0.5],
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Missing or broken fields take the kind's defaults. */
export function makeShot(partial: Partial<Shot> = {}): Shot {
  const kind = SHOT_KINDS.find((k) => k === partial.kind) ?? 'kick';
  const fallback = SHOT_DEFAULTS[kind];
  const unit = (id: ShotParam) => clamp(finiteOr(partial[id], fallback[id]!), 0, 1);
  return {
    version: 1,
    seed: finiteOr(partial.seed, 1) >>> 0,
    kind,
    midi: clamp(Math.round(finiteOr(partial.midi, fallback.midi!)), SHOT_MIDI_MIN, SHOT_MIDI_MAX),
    body: partial.body === 'sound' ? 'sound' : 'sine',
    sweep: unit('sweep'),
    snap: unit('snap'),
    decay: unit('decay'),
    tone: unit('tone'),
    noise: unit('noise'),
    drive: unit('drive'),
    crush: unit('crush'),
  };
}

export function parseShot(value: unknown): Shot | null {
  if (typeof value !== 'object' || value === null) return null;
  const data = value as Record<string, unknown>;
  if (data.version !== 1) return null;
  if (!SHOT_KINDS.some((kind) => kind === data.kind)) return null;
  if (typeof data.seed !== 'number' || !Number.isFinite(data.seed)) return null;
  if (typeof data.midi !== 'number' || !Number.isFinite(data.midi)) return null;
  return makeShot(data as Partial<Shot>);
}

export function hashShot(shot: Shot, recipe?: Recipe): string {
  const parts = [
    shot.seed,
    shot.kind,
    shot.midi,
    shot.body,
    ...SHOT_PARAMS.map((id) => shot[id].toFixed(4)),
    ...(shot.body === 'sound' && recipe ? [canonicalRecipe(recipe)] : []),
  ];
  return hashText(parts.join('|'));
}

const MUTATE_SEMITONES = 2;

export function randomShot(shot: Shot, seed: number, amount: RandomAmount): Shot {
  const rng = createRng(mixSeed(seed, 1));
  const ranges = SHOT_RANGES[shot.kind];
  const next: Partial<Record<ShotParam, number>> = {};
  for (const id of SHOT_PARAMS) {
    const [low, high] = ranges[id];
    const target = low + (high - low) * rng();
    let value = target;
    if (amount === 'mutate') value = shot[id] + (target - shot[id]) * (0.3 + 0.5 * rng());
    else if (amount === 'nudge') value = shot[id] + (2 * rng() - 1) * 0.06 * (high - low);
    next[id] = clamp(value, low, high);
  }
  const [low, high] = ranges.midi;
  let midi = shot.midi;
  if (amount === 'wild') midi = low + Math.floor(rng() * (high - low + 1));
  else if (amount === 'mutate') {
    midi += Math.floor(rng() * (2 * MUTATE_SEMITONES + 1)) - MUTATE_SEMITONES;
  }
  return makeShot({ ...shot, ...next, seed: mixSeed(seed, 2), midi: clamp(midi, low, high) });
}

/** The base's own kind varies the base; the others vary their defaults with the base's body. */
export function shotKit(seed: number, base: Shot): Shot[] {
  return SHOT_KINDS.map((kind, i) => {
    const from =
      kind === base.kind ? base : makeShot({ ...SHOT_DEFAULTS[kind], kind, body: base.body });
    return randomShot(from, mixSeed(seed, 10 + i), 'mutate');
  });
}

function factory(name: string, kind: ShotKind, v: Values, seed: number) {
  return { name, shot: makeShot({ ...v, kind, seed }) };
}

export const FACTORY_SHOTS: readonly { name: string; shot: Shot }[] = [
  factory('Warehouse Kick', 'kick', values(31, 0.68, 0.75, 0.5, 0.55, 0.15, 0.55, 0), 1),
  factory('Deep Kick', 'kick', values(28, 0.55, 0.6, 0.68, 0.35, 0.25, 0.2, 0), 2),
  factory('Low Tom', 'tom', values(38, 0.3, 0.5, 0.45, 0.45, 0.08, 0.25, 0), 3),
  factory('Tunnel Tom', 'tom', values(45, 0.45, 0.35, 0.55, 0.6, 0.15, 0.5, 0.1), 4),
  factory('Grit Snare', 'snare', values(50, 0.4, 0.7, 0.38, 0.55, 0.65, 0.55, 0.2), 5),
  factory('Tight Snare', 'snare', values(55, 0.35, 0.85, 0.24, 0.65, 0.5, 0.25, 0), 6),
  factory('Dirty Clap', 'clap', values(60, 0, 0.6, 0.38, 0.4, 0.8, 0.6, 0.2), 7),
  factory('Wide Clap', 'clap', values(60, 0, 0.3, 0.5, 0.6, 1, 0.2, 0), 8),
  factory('Tin Hat', 'hat', values(62, 0, 0.5, 0.14, 0.55, 0.1, 0.15, 0), 9),
  factory('Open Hat', 'hat', values(60, 0, 0.5, 0.45, 0.35, 0.2, 0.2, 0), 10),
  factory('Laser Zap', 'zap', values(36, 0.85, 0.45, 0.3, 0.85, 0, 0.3, 0), 11),
  factory('Acid Zap', 'zap', values(43, 0.7, 0.3, 0.22, 0.9, 0.05, 0.55, 0.3), 12),
  factory('Iron Perc', 'perc', values(65, 0.15, 0.85, 0.3, 0.7, 0.08, 0.5, 0.15), 13),
  factory('Click Perc', 'perc', values(69, 0.4, 0.95, 0.1, 0.8, 0.3, 0.3, 0), 14),
  factory('Steam Burst', 'noise', values(60, 0.15, 0.4, 0.4, 0.7, 0.85, 0.2, 0), 15),
  factory('Falling Noise', 'noise', values(60, 0.8, 0.1, 0.75, 0.4, 0.4, 0.25, 0), 16),
];
