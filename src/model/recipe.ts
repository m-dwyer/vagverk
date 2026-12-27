import { decodeCycles } from '../dsp/cycles.ts';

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
  'own',
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
/** The built-in sources; `own` needs data, so the interface offers it on its own. */
export const STANDARD_SOURCES: readonly SourceKind[] = SOURCE_KINDS.filter(
  (kind) => kind !== 'own',
);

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
  'bend',
  'sync',
  'clip',
  'stretch',
  'formant',
  'formantFreq',
] as const;
export type ParamId = (typeof PARAM_IDS)[number];

// Frozen: the hash always covers these, so older recipes keep their file names.
const ORIGINAL_PARAM_IDS: readonly ParamId[] = [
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
];
const ADDED_PARAM_IDS = PARAM_IDS.filter((id) => !ORIGINAL_PARAM_IDS.includes(id));

export const MACRO_IDS = ['bright', 'dirt', 'body', 'twist'] as const;
export type MacroId = (typeof MACRO_IDS)[number];

export type Params = Readonly<Record<ParamId, number>>;
export type Macros = Readonly<Record<MacroId, number>>;

export const LAYER_MODES = ['mix', 'ring', 'am', 'fade'] as const;
export type LayerMode = (typeof LAYER_MODES)[number];

export interface Layer {
  readonly on: boolean;
  readonly source: SourceKind;
  readonly mode: LayerMode;
  readonly level: number;
  readonly colour: number;
  readonly ratio: number;
  /** Plays the layer at this harmonic of the base. */
  readonly multiple: number;
  readonly phase: number;
}

export const MAX_LAYERS = 3;
export const PIN_COUNT = 32;
/** Index 0 is harmonic 1. */
export type Pins = readonly (number | null)[];
export const NO_PINS: Pins = Array.from({ length: PIN_COUNT }, () => null);

export const LOCK_IDS = ['source', 'layers', 'pins', ...PARAM_IDS] as const;
export type LockId = (typeof LOCK_IDS)[number];

export interface Recipe {
  readonly version: 1;
  readonly seed: number;
  readonly midi: number;
  readonly source: SourceKind;
  readonly params: Params;
  readonly macros: Macros;
  readonly layers: readonly Layer[];
  readonly pins: Pins;
  /** The drawn, written or imported cycles that the `own` source plays; see dsp/cycles.ts. */
  readonly own: string | null;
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
  bend: { min: -1, max: 1, default: 0 },
  sync: { min: 0, max: 1, default: 0 },
  clip: { min: 0, max: 1, default: 0 },
  stretch: { min: 0, max: 1, default: 0 },
  formant: { min: 0, max: 1, default: 0 },
  formantFreq: { min: 0, max: 1, default: 0.5 },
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

export function makeLayer(partial: Partial<Layer> = {}): Layer {
  const unit = (value: unknown, fallback: number) => clamp(finiteOr(value, fallback), 0, 1);
  const whole = (value: unknown, fallback: number, max: number) =>
    Math.round(clamp(finiteOr(value, fallback), 1, max));
  return {
    on: typeof partial.on === 'boolean' ? partial.on : true,
    source: SOURCE_KINDS.find((kind) => kind === partial.source) ?? 'sine',
    mode: LAYER_MODES.find((mode) => mode === partial.mode) ?? 'mix',
    level: unit(partial.level, 0.5),
    colour: unit(partial.colour, 0),
    ratio: whole(partial.ratio, 2, 16),
    multiple: whole(partial.multiple, 1, 8),
    phase: unit(partial.phase, 0),
  };
}

function makePins(pins: readonly unknown[] = NO_PINS): Pins {
  return Array.from({ length: PIN_COUNT }, (_, i) => {
    const value = pins[i];
    return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0, 1) : null;
  });
}

export function makeRecipe(
  partial: {
    seed?: number;
    midi?: number;
    source?: SourceKind;
    params?: Partial<Record<ParamId, number>>;
    macros?: Partial<Record<MacroId, number>>;
    layers?: readonly Partial<Layer>[];
    pins?: Pins;
    own?: string | null;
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
    layers: (partial.layers ?? []).slice(0, MAX_LAYERS).map((layer) => makeLayer(layer)),
    pins: makePins(partial.pins),
    own: typeof partial.own === 'string' && decodeCycles(partial.own) ? partial.own : null,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isKnownLayer(value: unknown): value is Partial<Layer> {
  return isObject(value) && SOURCE_KINDS.some((kind) => kind === value.source);
}

export function parseLocks(value: unknown): LockId[] {
  if (!Array.isArray(value)) return [];
  return LOCK_IDS.filter((id) => value.includes(id));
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
    layers: Array.isArray(value.layers) ? value.layers.filter(isKnownLayer) : [],
    pins: Array.isArray(value.pins) ? (value.pins as Pins) : NO_PINS,
    own: typeof value.own === 'string' ? value.own : null,
  });
}

function extraHashParts(recipe: Recipe): string[] {
  const params = ADDED_PARAM_IDS.filter((id) => recipe.params[id] !== PARAM_SPECS[id].default).map(
    (id) => `${id}=${recipe.params[id].toFixed(4)}`,
  );
  const layers = recipe.layers.map((layer) => {
    const fields = [
      layer.on ? 1 : 0,
      layer.source,
      layer.mode,
      layer.level.toFixed(4),
      layer.colour.toFixed(4),
      layer.ratio,
      layer.multiple,
      layer.phase.toFixed(4),
    ];
    return `L${fields.join(',')}`;
  });
  const pins = recipe.pins.flatMap((pin, i) =>
    pin === null ? [] : [`P${i + 1}=${pin.toFixed(3)}`],
  );
  const usesOwn = recipe.source === 'own' || recipe.layers.some((layer) => layer.source === 'own');
  const own = usesOwn && recipe.own !== null ? [`O${recipe.own}`] : [];
  return [...params, ...layers, ...pins, ...own];
}

export function canonicalRecipe(recipe: Recipe): string {
  return [
    recipe.seed,
    recipe.midi,
    recipe.source,
    ...ORIGINAL_PARAM_IDS.map((id) => recipe.params[id].toFixed(4)),
    ...MACRO_IDS.map((id) => recipe.macros[id].toFixed(4)),
    ...extraHashParts(recipe),
  ].join('|');
}

export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return ((h >>> 16) ^ (h & 0xffff)).toString(16).padStart(4, '0').toUpperCase();
}

export function hashRecipe(recipe: Recipe): string {
  return hashText(canonicalRecipe(recipe));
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
