import { parseFormula } from '../model/formula.ts';
import type { FxFitId } from '../model/fx-fit.ts';
import { FX_FITS } from '../model/fx-fit.ts';
import type { RandomAmount } from '../model/randomise.ts';
import type { LockId, MacroId, ParamId, SourceKind } from '../model/recipe.ts';
import {
  LOCK_IDS,
  MACRO_IDS,
  MIDI_MAX,
  MIDI_MIN,
  PARAM_IDS,
  PARAM_SPECS,
  STANDARD_SOURCES,
} from '../model/recipe.ts';
import type { ShotBody, ShotKind, ShotParam } from '../model/shot.ts';
import {
  SHOT_DEFAULTS,
  SHOT_KINDS,
  SHOT_MIDI_MAX,
  SHOT_MIDI_MIN,
  SHOT_PARAMS,
} from '../model/shot.ts';
import type { ChordId } from '../model/stack.ts';
import { CHORD_IDS, LOOP_SECONDS, SWEEPS } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { FACTORY_PRESETS, STYLE_IDS } from '../model/styles.ts';
import type { Morph, Path, WaveCount } from '../model/table.ts';
import { MORPHS, PATHS, WAVE_COUNTS } from '../model/table.ts';

export const TARGET_IDS = ['digitakt2', 'tonverk', 'both', 'custom'] as const;
export const AMOUNT_IDS = ['none', 'nudge', 'mutate', 'wild'] as const;
export const BODIES = ['sine', 'sound'] as const;
export const MEASURE_IDS = [
  'brightness',
  'weight',
  'richness',
  'movement',
  'width',
  'crest',
  'seconds',
] as const;

export const MAX_ENTRY_COUNT = 200;
export const MAX_SET_COUNT = 1000;

export type Range = number | readonly [number, number];
export type Amount = RandomAmount | 'none';
export type Keep = Partial<Record<(typeof MEASURE_IDS)[number], readonly [number, number]>>;

export interface WaveEntry {
  name: string;
  /** Missing only for `wave` entries, which then make one sound for each file. */
  count?: number;
  amount: Amount;
  style: StyleId;
  /** A `wave` or `formula` with no style or preset named: it starts with no shaping at all. */
  neutral?: boolean;
  preset?: string;
  source?: SourceKind | readonly SourceKind[];
  macros?: Partial<Record<MacroId, Range>>;
  params?: Partial<Record<ParamId, Range>>;
  lock?: readonly LockId[];
  motion?: Range;
  path?: Path;
  waves?: WaveCount;
  morph?: Morph;
  thick?: Range;
  chord?: ChordId | readonly ChordId[];
  seconds?: (typeof LOOP_SECONDS)[number];
  detune?: Range;
  width?: Range;
  wander?: Range;
  sweeps?: (typeof SWEEPS)[number];
  fit?: FxFitId;
  formula?: string;
  wave?: string | readonly string[];
  wavetable?: boolean;
  octaves?: boolean;
  chain?: boolean;
  /** Missing when neither the entry nor the set names a pitch; the preset or style then decides. */
  midi?: number;
  keep?: Keep;
  distinct?: number;
}

export interface HitEntry {
  name: string;
  hits: ShotKind | 'kit';
  count: number;
  amount: Amount;
  /** The pitch as far as the entry names it; see `hitMidi`. */
  midi?: number;
  key?: number;
  octave?: number;
  /** The set's key, when the entry names no pitch; only pitched kinds follow it. */
  setKey?: number;
  params?: Partial<Record<ShotParam, Range>>;
  lock?: readonly ShotParam[];
  body?: ShotBody;
  style?: StyleId;
  preset?: string;
  source?: SourceKind | readonly SourceKind[];
  chain?: boolean;
  keep?: Keep;
  distinct?: number;
}

export type Entry = WaveEntry | HitEntry;

export interface SoundSet {
  name: string;
  target: 'digitakt2' | 'tonverk' | 'both' | 'custom';
  seed: number;
  midi: number;
  sounds: readonly Entry[];
}

export interface SetError {
  path: string;
  message: string;
}

export const SET_FIELDS = ['name', 'target', 'seed', 'key', 'octave', 'midi', 'sounds'] as const;
const SHARED_FIELDS = [
  'name',
  'count',
  'amount',
  'style',
  'preset',
  'source',
  'params',
  'lock',
  'chain',
  'key',
  'octave',
  'midi',
  'keep',
  'distinct',
] as const;
export const WAVE_FIELDS = [
  ...SHARED_FIELDS,
  'macros',
  'motion',
  'path',
  'waves',
  'morph',
  'thick',
  'chord',
  'seconds',
  'detune',
  'width',
  'wander',
  'sweeps',
  'fit',
  'formula',
  'wave',
  'wavetable',
  'octaves',
] as const;
export const HIT_FIELDS = [...SHARED_FIELDS, 'hits', 'body'] as const;

const NOTES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};
const DEFAULT_PITCH = 36;
const KEYED_KINDS: readonly ShotKind[] = ['kick', 'tom', 'zap', 'perc'];

/** The note of a key nearest to `target`, going down on a tie, kept within the hits' range. */
function nearestNote(key: number, target: number): number {
  const up = (((key - target) % 12) + 12) % 12;
  const note = up < 6 ? target + up : target + up - 12;
  if (note < SHOT_MIDI_MIN) return note + 12;
  return note > SHOT_MIDI_MAX ? note - 12 : note;
}

/** The note the set or entry asks of a kind; undefined leaves the kind its default. */
export function hitMidi(
  entry: Pick<HitEntry, 'midi' | 'key' | 'octave' | 'setKey'>,
  kind: ShotKind,
): number | undefined {
  const { midi, key, octave, setKey } = entry;
  if (midi !== undefined) return midi;
  const fallback = SHOT_DEFAULTS[kind].midi!;
  if (octave !== undefined) return 12 * octave + (key ?? fallback % 12);
  if (key !== undefined) return nearestNote(key, fallback);
  if (setKey === undefined || !KEYED_KINDS.includes(kind)) return undefined;
  return nearestNote(setKey, fallback);
}

export function entrySlug(name: string, taken?: Set<string>): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sound';
  let slug = base;
  for (let n = 2; taken?.has(slug); n++) slug = `${base}-${n}`;
  taken?.add(slug);
  return slug;
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + change);
    }
    row = next;
  }
  return row[b.length]!;
}

function nearest(word: string, valid: readonly string[]): string | undefined {
  let best: string | undefined;
  let distance = 3;
  for (const option of valid) {
    const d = editDistance(word.toLowerCase(), option.toLowerCase());
    if (d < distance) {
      best = option;
      distance = d;
    }
  }
  return best;
}

type Fields = Record<string, unknown>;
type Fail = (path: string, message: string) => undefined;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unknown(what: string, word: string, valid: readonly string[]): string {
  const close = nearest(word, valid);
  if (close !== undefined) return `Unknown ${what}. Did you mean "${close}"?`;
  return `Unknown ${what}. Use one of: ${valid.join(', ')}.`;
}

/** Readers for one object; each reports its own mistakes and gives undefined for them. */
function reader(fields: Fields, at: string, fail: Fail) {
  const path = (key: string) => (at ? `${at}.${key}` : key);
  const has = (key: string) => Object.hasOwn(fields, key);

  function choice<T extends string>(
    value: unknown,
    where: string,
    what: string,
    valid: readonly T[],
  ): T | undefined {
    const found = valid.find((option) => option === value);
    if (found !== undefined) return found;
    if (typeof value !== 'string') return fail(where, `Must be one of: ${valid.join(', ')}.`);
    return fail(where, unknown(what, value, valid));
  }

  function number(
    value: unknown,
    where: string,
    min: number,
    max: number,
    whole = false,
  ): number | undefined {
    const ok = typeof value === 'number' && value >= min && value <= max;
    if (ok && (!whole || Number.isInteger(value))) return value;
    return fail(where, `Must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}.`);
  }

  function pair(value: unknown, where: string, min: number, max: number) {
    if (!Array.isArray(value) || value.length !== 2) {
      return fail(where, 'Must be a pair: [low, high].');
    }
    const low = number(value[0], `${where}[0]`, min, max);
    const high = number(value[1], `${where}[1]`, min, max);
    if (low === undefined || high === undefined) return undefined;
    if (low > high) return fail(where, 'The low end is above the high end.');
    return [low, high] as const;
  }

  function range(value: unknown, where: string, min: number, max: number): Range | undefined {
    if (Array.isArray(value)) return pair(value, where, min, max);
    if (typeof value === 'number' && value >= min && value <= max) return value;
    return fail(where, `Must be a number from ${min} to ${max}, or [low, high].`);
  }

  return {
    path,
    has,
    choice<T extends string>(key: string, what: string, valid: readonly T[]) {
      return has(key) ? choice(fields[key], path(key), what, valid) : undefined;
    },
    choices<T extends string>(key: string, what: string, valid: readonly T[]) {
      if (!has(key)) return undefined;
      const value = fields[key];
      if (!Array.isArray(value)) return choice(value, path(key), what, valid);
      if (value.length === 0) return fail(path(key), 'The list is empty.');
      const out = value.map((item, i) => choice(item, `${path(key)}[${i}]`, what, valid));
      return out.filter((item) => item !== undefined);
    },
    number(key: string, min: number, max: number, whole = false) {
      return has(key) ? number(fields[key], path(key), min, max, whole) : undefined;
    },
    oneOf<T extends number>(key: string, valid: readonly T[]) {
      if (!has(key)) return undefined;
      const found = valid.find((option) => option === fields[key]);
      return found ?? fail(path(key), `Must be one of: ${valid.join(', ')}.`);
    },
    range(key: string, min: number, max: number) {
      return has(key) ? range(fields[key], path(key), min, max) : undefined;
    },
    flag(key: string) {
      if (!has(key)) return undefined;
      const value = fields[key];
      return typeof value === 'boolean' ? value : fail(path(key), 'Must be true or false.');
    },
    text(key: string) {
      if (!has(key)) return undefined;
      const value = fields[key];
      if (typeof value === 'string' && value.trim() !== '') return value;
      return fail(path(key), 'Must be some text.');
    },
    /** An object whose keys are all known, read one by one. */
    group<K extends string, V>(
      key: string,
      what: string,
      valid: readonly K[],
      read: (value: unknown, where: string, id: K) => V | undefined,
    ): Partial<Record<K, V>> | undefined {
      if (!has(key)) return undefined;
      const value = fields[key];
      if (!isFields(value)) return fail(path(key), 'Must be an object.');
      const out: Partial<Record<K, V>> = {};
      for (const name of Object.keys(value)) {
        const where = `${path(key)}.${name}`;
        const id = valid.find((option) => option === name);
        if (id === undefined) {
          fail(where, unknown(what, name, valid));
          continue;
        }
        const item = read(value[name], where, id);
        if (item !== undefined) out[id] = item;
      }
      return out;
    },
  };
}

const inner = {
  range(value: unknown, where: string, min: number, max: number, fail: Fail) {
    return reader({ value }, '', (_, message) => fail(where, message)).range('value', min, max);
  },
  pair(
    value: unknown,
    where: string,
    min: number,
    max: number,
    fail: Fail,
  ): [number, number] | undefined {
    if (!Array.isArray(value) || value.length !== 2) {
      return fail(where, 'Must be a pair: [low, high].');
    }
    const [low, high] = value as unknown[];
    const inside = (v: unknown): v is number => typeof v === 'number' && v >= min && v <= max;
    if (!inside(low) || !inside(high)) {
      return fail(where, `Both ends must be numbers from ${min} to ${max}.`);
    }
    if (low > high) return fail(where, 'The low end is above the high end.');
    return [low, high];
  },
};

interface Pitch {
  midi?: number;
  key?: number;
  octave?: number;
}

function readPitch(fields: Fields, read: ReturnType<typeof reader>, fail: Fail): Pitch {
  const pitch: Pitch = {};
  if (read.has('key')) {
    const value = fields.key;
    const text =
      typeof value === 'string'
        ? value.replace(/^[a-g]/, (c) => c.toUpperCase()).replace(/^(.)[♯s]$/, '$1#')
        : '';
    const name = text.replace('♭', 'b');
    if (Object.hasOwn(NOTES, name)) pitch.key = NOTES[name];
    else fail(read.path('key'), 'Unknown key. Use C, C#, Db, D and so on up to B.');
  }
  const octave = read.number('octave', 0, 7, true);
  if (octave !== undefined) pitch.octave = octave;
  const midi = read.number('midi', MIDI_MIN, MIDI_MAX, true);
  if (midi !== undefined) pitch.midi = midi;
  if (read.has('midi') && (read.has('key') || read.has('octave'))) {
    fail(read.path('midi'), 'Use either "midi" or "key" and "octave", not both.');
  }
  return pitch;
}

function hasPitch(pitch: Pitch): boolean {
  return pitch.midi !== undefined || pitch.key !== undefined || pitch.octave !== undefined;
}

/** The entry's pitch over the set's, keeping what each leaves unsaid open. */
function joinPitch(set: Pitch, entry: Pitch): Pitch {
  if (entry.midi !== undefined) return { midi: entry.midi };
  if (entry.key === undefined && entry.octave === undefined) return set;
  const key = entry.key ?? (set.midi === undefined ? set.key : set.midi % 12);
  const octave = entry.octave ?? (set.midi === undefined ? set.octave : Math.floor(set.midi / 12));
  return {
    ...(key === undefined ? {} : { key }),
    ...(octave === undefined ? {} : { octave }),
  };
}

function noteOf(pitch: Pitch, fallback: number): number {
  return (
    pitch.midi ?? 12 * (pitch.octave ?? Math.floor(fallback / 12)) + (pitch.key ?? fallback % 12)
  );
}

function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

function parseEntry(value: unknown, at: string, setPitch: Pitch, fail: Fail): Entry | undefined {
  if (!isFields(value)) return fail(at, 'Must be an object.');
  const read = reader(value, at, fail);
  const isHit = read.has('hits');
  const valid: readonly string[] = isHit ? HIT_FIELDS : WAVE_FIELDS;
  const other: readonly string[] = isHit ? WAVE_FIELDS : HIT_FIELDS;
  for (const key of Object.keys(value)) {
    if (valid.includes(key)) continue;
    if (other.includes(key)) {
      fail(read.path(key), isHit ? 'This setting is not for hits.' : 'This setting is for hits.');
    } else fail(read.path(key), unknown('setting', key, valid));
  }

  const presetNames = FACTORY_PRESETS.map((p) => p.name);
  const preset = read.choice('preset', 'preset', presetNames);
  const found = FACTORY_PRESETS.find((p) => p.name === preset);
  const style = read.choice('style', 'style', STYLE_IDS);
  const source = read.choices('source', 'source', STANDARD_SOURCES);
  const count = read.number('count', 1, MAX_ENTRY_COUNT, true);
  const neutral =
    !isHit &&
    (read.has('wave') || read.has('formula')) &&
    !read.has('style') &&
    !read.has('preset');
  const single = count === undefined || count === 1;
  const amount =
    read.choice('amount', 'amount', AMOUNT_IDS) ??
    (neutral ? (single ? 'none' : 'nudge') : 'mutate');
  if (amount === 'none' && count !== undefined && count > 1) {
    fail(read.path('count'), 'With amount "none" every sound is the same. Use a count of 1.');
  }
  const own = readPitch(value, read, fail);
  const pitch = joinPitch(setPitch, own);
  const chain = read.flag('chain');
  const distinct = read.number('distinct', 0, 1);
  const keep = read.group('keep', 'measure', MEASURE_IDS, (item, where, id) => {
    const max = id === 'crest' || id === 'seconds' ? 1000 : 1;
    return inner.pair(item, where, 0, max, fail);
  });
  const name = read.text('name');

  if (isHit) {
    const hits = read.choice('hits', 'hit kind', [...SHOT_KINDS, 'kit'] as const);
    const params = read.group('params', 'setting', SHOT_PARAMS, (item, where) =>
      inner.range(item, where, 0, 1, fail),
    );
    let lock: ShotParam[] | undefined;
    if (read.has('lock')) {
      const list = Array.isArray(value.lock)
        ? read.choices('lock', 'lock', SHOT_PARAMS)
        : fail(read.path('lock'), 'Must be a list.');
      lock = list as ShotParam[] | undefined;
    }
    const body = read.choice('body', 'body', BODIES);
    if (hits === undefined) return undefined;
    const setKey = hasPitch(own)
      ? undefined
      : setPitch.midi === undefined
        ? setPitch.key
        : setPitch.midi % 12;
    const outside = (hits === 'kit' ? SHOT_KINDS : [hits]).some((kind) => {
      const midi = hitMidi(own, kind);
      return midi !== undefined && (midi < SHOT_MIDI_MIN || midi > SHOT_MIDI_MAX);
    });
    if (outside) fail(at, `Hits need a pitch from MIDI ${SHOT_MIDI_MIN} to ${SHOT_MIDI_MAX}.`);
    const label = hits.charAt(0).toUpperCase() + hits.slice(1);
    return defined<HitEntry>({
      name: name ?? label,
      hits,
      count: count ?? 1,
      amount,
      ...own,
      setKey,
      params,
      lock,
      body,
      style,
      preset,
      source,
      chain,
      keep,
      distinct,
    });
  }

  const formula = read.text('formula');
  if (formula !== undefined) {
    const parsed = parseFormula(formula);
    if (!parsed.ok) fail(read.path('formula'), `${parsed.message} (at character ${parsed.at + 1})`);
  }
  let wave: string | string[] | undefined;
  if (read.has('wave')) {
    const given = value.wave;
    const isPath = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
    if (isPath(given)) wave = given;
    else if (Array.isArray(given) && given.length > 0 && given.every(isPath)) wave = given;
    else fail(read.path('wave'), 'Must be a file or folder name, or a list of them.');
  }
  if (read.has('wave') && read.has('formula')) {
    fail(read.path('formula'), 'Use either "wave" or "formula", not both.');
  }
  for (const key of ['wave', 'formula']) {
    if (read.has(key) && read.has('source')) {
      fail(read.path('source'), `"source" cannot be used with "${key}".`);
    }
  }
  const macros = read.group('macros', 'macro', MACRO_IDS, (item, where) =>
    inner.range(item, where, 0, 1, fail),
  );
  const params = read.group('params', 'setting', PARAM_IDS, (item, where, id) =>
    inner.range(item, where, PARAM_SPECS[id].min, PARAM_SPECS[id].max, fail),
  );
  let lock: LockId[] | undefined;
  if (read.has('lock')) {
    const list = Array.isArray(value.lock)
      ? read.choices('lock', 'lock', LOCK_IDS)
      : fail(read.path('lock'), 'Must be a list.');
    lock = list as LockId[] | undefined;
  }
  let midi: number | undefined;
  if (hasPitch(pitch)) {
    midi = noteOf(pitch, DEFAULT_PITCH);
    if (midi < MIDI_MIN || midi > MIDI_MAX) {
      fail(at, `The pitch must be from MIDI ${MIDI_MIN} to ${MIDI_MAX}.`);
    }
  }
  return defined<WaveEntry>({
    name: name ?? preset ?? (style ?? 'acid').replace(/^./, (c) => c.toUpperCase()),
    count: count ?? (wave === undefined ? 1 : undefined),
    amount,
    style: style ?? found?.style ?? 'acid',
    neutral: neutral || undefined,
    preset,
    source,
    macros,
    params,
    lock,
    motion: read.range('motion', 0, 1),
    path: read.choice('path', 'path', PATHS),
    waves: read.oneOf('waves', WAVE_COUNTS),
    morph: read.choice('morph', 'morph', MORPHS),
    thick: read.range('thick', 0, 1),
    chord: read.choices('chord', 'chord', CHORD_IDS),
    seconds: read.oneOf('seconds', LOOP_SECONDS),
    detune: read.range('detune', 0, 1),
    width: read.range('width', 0, 1),
    wander: read.range('wander', 0, 1),
    sweeps: read.oneOf('sweeps', SWEEPS),
    fit: read.choice(
      'fit',
      'fit',
      FX_FITS.map((f) => f.id),
    ),
    formula,
    wave,
    wavetable: read.flag('wavetable'),
    octaves: read.flag('octaves'),
    chain,
    midi,
    keep,
    distinct,
  });
}

export function parseSet(
  json: unknown,
): { ok: true; set: SoundSet } | { ok: false; errors: SetError[] } {
  const errors: SetError[] = [];
  const fail: Fail = (path, message) => {
    errors.push({ path, message });
    return undefined;
  };
  if (!isFields(json)) {
    return { ok: false, errors: [{ path: '', message: 'A set must be a JSON object.' }] };
  }
  for (const key of Object.keys(json)) {
    if (!SET_FIELDS.some((field) => field === key)) {
      fail(key, unknown('setting', key, SET_FIELDS));
    }
  }
  const read = reader(json, '', fail);
  const name = read.text('name');
  const target = read.choice('target', 'target', TARGET_IDS);
  const seed = read.number('seed', 0, 0xffffffff, true);
  const pitch = readPitch(json, read, fail);
  const midi = noteOf(pitch, DEFAULT_PITCH);
  if (midi < MIDI_MIN || midi > MIDI_MAX) {
    fail('octave', `The pitch must be from MIDI ${MIDI_MIN} to ${MIDI_MAX}.`);
  }

  const sounds: Entry[] = [];
  if (!Array.isArray(json.sounds) || json.sounds.length === 0) {
    fail('sounds', 'Needs a list with at least one entry.');
  } else {
    let total = 0;
    json.sounds.forEach((value: unknown, i) => {
      const entry = parseEntry(value, `sounds[${i}]`, pitch, fail);
      if (!entry) return;
      sounds.push(entry);
      total += (entry.count ?? 1) * ('hits' in entry && entry.hits === 'kit' ? 8 : 1);
    });
    if (total > MAX_SET_COUNT) {
      fail('sounds', `This makes ${total} sounds. The limit is ${MAX_SET_COUNT}.`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    set: {
      name: name ?? 'Sounds',
      target: target ?? 'both',
      seed: seed ?? 1,
      midi,
      sounds,
    },
  };
}
