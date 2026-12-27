export const SOURCE_KINDS = [
  'sine',
  'triangle',
  'saw',
  'pulse',
  'organ',
  'fm',
  'sync',
  'resonant',
  'vowel',
  'metal',
  'noise',
  'chip',
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const PARAM_IDS = [
  'colour',
  'ratio',
  'asym',
  'drive',
  'fold',
  'rectify',
  'tilt',
  'oddEven',
  'comb',
  'combSpacing',
  'cutoff',
  'reso',
  'scatter',
  'sub',
  'bits',
  'rate',
] as const;
export type ParamId = (typeof PARAM_IDS)[number];

export const MACRO_IDS = ['bright', 'dirt', 'body', 'twist'] as const;
export type MacroId = (typeof MACRO_IDS)[number];

export type Params = Readonly<Record<ParamId, number>>;
export type Macros = Readonly<Record<MacroId, number>>;

export interface Recipe {
  readonly version: 1;
  readonly seed: number;
  readonly midi: number;
  readonly source: SourceKind;
  readonly params: Params;
  readonly macros: Macros;
}

export interface ParamSpec {
  min: number;
  max: number;
  default: number;
  integer?: true;
}

export const PARAM_SPECS: Record<ParamId, ParamSpec> = {
  colour: { min: 0, max: 1, default: 0 },
  ratio: { min: 1, max: 16, default: 2, integer: true },
  asym: { min: -1, max: 1, default: 0 },
  drive: { min: 0, max: 1, default: 0 },
  fold: { min: 0, max: 1, default: 0 },
  rectify: { min: 0, max: 1, default: 0 },
  tilt: { min: -1, max: 1, default: 0 },
  oddEven: { min: -1, max: 1, default: 0 },
  comb: { min: 0, max: 1, default: 0 },
  combSpacing: { min: 2, max: 16, default: 4, integer: true },
  cutoff: { min: 0, max: 1, default: 1 },
  reso: { min: 0, max: 1, default: 0 },
  scatter: { min: 0, max: 1, default: 0 },
  sub: { min: 0, max: 1, default: 0 },
  bits: { min: 0, max: 1, default: 0 },
  rate: { min: 0, max: 1, default: 0 },
};

export const MACRO_DEFAULTS: Macros = { bright: 0.5, dirt: 0, body: 0.5, twist: 0.5 };

export const MIDI_MIN = 12;
export const MIDI_MAX = 84;
export const DEFAULT_MIDI = 36;

const DEFAULT_SOURCE: SourceKind = 'saw';
const DEFAULT_SEED = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function fitParam(id: ParamId, value: unknown): number {
  const spec = PARAM_SPECS[id];
  const clamped = clamp(finiteOr(value, spec.default), spec.min, spec.max);
  return spec.integer ? Math.round(clamped) : clamped;
}

function buildParams(value: (id: ParamId) => unknown): Params {
  return Object.fromEntries(PARAM_IDS.map((id) => [id, fitParam(id, value(id))])) as Params;
}

export function makeRecipe(
  partial: {
    seed?: number;
    midi?: number;
    source?: SourceKind;
    params?: Partial<Record<ParamId, number>>;
    macros?: Partial<Record<MacroId, number>>;
  } = {},
): Recipe {
  const macros = Object.fromEntries(
    MACRO_IDS.map((id) => [id, clamp(finiteOr(partial.macros?.[id], MACRO_DEFAULTS[id]), 0, 1)]),
  ) as Macros;
  return {
    version: 1,
    seed: finiteOr(partial.seed, DEFAULT_SEED) >>> 0,
    midi: clamp(Math.round(finiteOr(partial.midi, DEFAULT_MIDI)), MIDI_MIN, MIDI_MAX),
    source: partial.source ?? DEFAULT_SOURCE,
    params: buildParams((id) => partial.params?.[id]),
    macros,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseRecipe(value: unknown): Recipe | null {
  if (!isObject(value) || value.version !== 1) return null;
  const { seed, midi, params, macros } = value;
  const source = SOURCE_KINDS.find((kind) => kind === value.source);
  if (source === undefined) return null;
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return null;
  if (typeof midi !== 'number' || !Number.isFinite(midi)) return null;
  // makeRecipe replaces anything that is not a finite number and reads only known keys.
  return makeRecipe({
    seed,
    midi,
    source,
    params: isObject(params) ? (params as Partial<Record<ParamId, number>>) : {},
    macros: isObject(macros) ? (macros as Partial<Record<MacroId, number>>) : {},
  });
}

export function hashRecipe(recipe: Recipe): string {
  const canonical = [
    recipe.seed,
    recipe.midi,
    recipe.source,
    ...PARAM_IDS.map((id) => recipe.params[id].toFixed(4)),
    ...MACRO_IDS.map((id) => recipe.macros[id].toFixed(4)),
  ].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h = Math.imul(h ^ canonical.charCodeAt(i), 0x01000193) >>> 0;
  }
  return ((h >>> 16) ^ (h & 0xffff)).toString(16).padStart(4, '0').toUpperCase();
}

export function resolveParams(recipe: Recipe): Params {
  const b = recipe.macros.bright - 0.5;
  const d = recipe.macros.dirt;
  const o = recipe.macros.body - 0.5;
  const t = recipe.macros.twist - 0.5;
  const offsets: Partial<Record<ParamId, number>> = {
    tilt: b * 1.2,
    cutoff: b * 0.9,
    drive: d * 0.7,
    fold: Math.max(0, d - 0.4) * 0.6,
    bits: Math.max(0, d - 0.6) * 0.9,
    sub: o * 1.2,
    colour: t,
  };
  return buildParams((id) => recipe.params[id] + (offsets[id] ?? 0));
}
