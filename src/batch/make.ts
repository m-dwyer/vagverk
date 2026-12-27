import { decodeCycles, encodeCycles } from '../dsp/cycles.ts';
import { createRng, mixSeed } from '../dsp/rng.ts';
import { formulaCycles, parseFormula } from '../model/formula.ts';
import { fitForFx } from '../model/fx-fit.ts';
import { isUsable, randomise } from '../model/randomise.ts';
import type { LockId, Recipe, SourceKind } from '../model/recipe.ts';
import { DEFAULT_MIDI, MACRO_IDS, makeRecipe, PARAM_IDS } from '../model/recipe.ts';
import type { Shot, ShotKind } from '../model/shot.ts';
import { makeShot, randomShot, SHOT_DEFAULTS, SHOT_KINDS, SHOT_PARAMS } from '../model/shot.ts';
import { makeStack, NO_STACK } from '../model/stack.ts';
import { FACTORY_PRESETS, STYLES, styleStart } from '../model/styles.ts';
import type { Sound } from '../model/table.ts';
import { makeTable, NO_TABLE } from '../model/table.ts';
import type { Profile } from './measure.ts';
import { difference, profileHit, profileWave } from './measure.ts';
import type { HitEntry, Range, SoundSet, WaveEntry } from './set.ts';
import { hitMidi, MAX_ENTRY_COUNT, MAX_SET_COUNT, MEASURE_IDS } from './set.ts';

export interface MadeWave {
  kind: 'wave';
  entry: number;
  index: number;
  name: string;
  sound: Sound;
  octaves: boolean;
}
export interface MadeHit {
  kind: 'hit';
  entry: number;
  index: number;
  name: string;
  shot: Shot;
  recipe: Recipe;
}
export type Made = MadeWave | MadeHit;
export interface MakeResult {
  made: Made[];
  notes: { entry: number; message: string }[];
}

const CANDIDATES = 12;
// Enough to choose from once there is a fallback; each candidate is a full render.
const FALLBACK_CANDIDATES = 6;
const NUDGE_FALLBACK_CANDIDATES = 4;
const DISTINCT = 0.02;
const NUDGE_DISTINCT = 0.005;
// Below these, a sound that misses the target counts as a copy.
const FLOOR = 0.0005;
const NUDGE_FLOOR = 0.000001;

type Reason = 'alike' | 'keep' | 'unusable';

const REASONS: Record<Reason, string> = {
  alike: 'the rest were too alike. Widen a range or use "wild".',
  keep: 'the rest were outside "keep". Widen it or use "wild".',
  unusable: 'the rest came out silent or too spiky. Change the settings.',
};

/** Always takes one number, so that a range never shifts the draws that follow it. */
function draw(range: Range | undefined, rng: () => number): number | undefined {
  const r = rng();
  if (range === undefined || typeof range === 'number') return range;
  return range[0] + (range[1] - range[0]) * r;
}

function drawAll<K extends string>(
  ids: readonly K[],
  ranges: Partial<Record<K, Range>> | undefined,
  rng: () => number,
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const id of ids) {
    const value = draw(ranges?.[id], rng);
    if (value !== undefined) out[id] = value;
  }
  return out;
}

function inTurn<T>(value: T | readonly T[] | undefined, index: number): T | undefined {
  return Array.isArray(value) ? (value as readonly T[])[index % value.length] : (value as T);
}

function formulaOwn(text: string): string | null {
  const parsed = parseFormula(text);
  if (!parsed.ok) return null;
  const cycles = formulaCycles(parsed.formula);
  return cycles && encodeCycles(cycles);
}

/** The note of an entry that names no pitch, where the set names none either. */
function defaultNote(entry: WaveEntry): number {
  const preset = FACTORY_PRESETS.find((p) => p.name === entry.preset);
  if (preset) return preset.recipe.midi;
  return entry.neutral ? DEFAULT_MIDI : STYLES[entry.style].midi;
}

function waveSound(
  entry: WaveEntry,
  midi: number,
  own: string | null,
  index: number,
  seed: number,
): Sound {
  const preset = FACTORY_PRESETS.find((p) => p.name === entry.preset);
  const rng = createRng(mixSeed(seed, 1));
  const macros = drawAll(MACRO_IDS, entry.macros, rng);
  const params = drawAll(PARAM_IDS, entry.params, rng);
  const motion = draw(entry.motion, rng);
  const thick = draw(entry.thick, rng);
  const detune = draw(entry.detune, rng);
  const width = draw(entry.width, rng);
  const wander = draw(entry.wander, rng);

  const base = preset
    ? makeRecipe({ ...preset.recipe, midi })
    : entry.neutral
      ? makeRecipe({ midi })
      : styleStart(entry.style, midi);
  const source = own === null ? inTurn<SourceKind>(entry.source, index) : ('own' as const);
  const set = (recipe: Recipe): Recipe =>
    makeRecipe({
      ...recipe,
      source: source ?? recipe.source,
      params: { ...recipe.params, ...params },
      macros: { ...recipe.macros, ...macros },
      own: own ?? recipe.own,
    });

  let recipe = set(base);
  if (entry.amount !== 'none') {
    const locks = new Set<LockId>(entry.lock);
    for (const id of PARAM_IDS) if (entry.params?.[id] !== undefined) locks.add(id);
    if (source !== undefined) locks.add('source');
    recipe = set(
      randomise(recipe, {
        amount: entry.amount,
        style: entry.style,
        seed: mixSeed(seed, 2),
        locks,
      }),
    );
  }
  if (entry.fit) recipe = set(fitForFx(recipe, entry.fit));

  // Several cycles are a journey, which only movement plays.
  const journey = own !== null && (decodeCycles(own)?.count ?? 0) > 1;
  const table = preset?.table ?? NO_TABLE;
  const stack = preset?.stack ?? NO_STACK;
  return {
    recipe,
    style: entry.style,
    table: makeTable({
      ...table,
      motion: motion ?? (journey ? 1 : table.motion),
      waves: entry.waves ?? table.waves,
      path: entry.path ?? table.path,
      morph: entry.morph ?? table.morph,
    }),
    stack: makeStack({
      ...stack,
      thick: thick ?? stack.thick,
      chord: inTurn(entry.chord, index) ?? stack.chord,
      detune: detune ?? stack.detune,
      width: width ?? stack.width,
      wander: wander ?? stack.wander,
      seconds: entry.seconds ?? stack.seconds,
      sweeps: entry.sweeps ?? stack.sweeps,
    }),
  };
}

function hitShot(entry: HitEntry, kind: ShotKind, seed: number): Shot {
  const rng = createRng(mixSeed(seed, 1));
  const params = drawAll(SHOT_PARAMS, entry.params, rng);
  const midi = hitMidi(entry, kind);
  const base = makeShot({
    ...SHOT_DEFAULTS[kind],
    kind,
    midi: midi ?? SHOT_DEFAULTS[kind].midi!,
    body: entry.body ?? 'sine',
    ...params,
  });
  if (entry.amount === 'none') return base;
  const next = randomShot(base, mixSeed(seed, 2), entry.amount);
  const locked = Object.fromEntries((entry.lock ?? []).map((id) => [id, base[id]]));
  return makeShot({ ...next, ...locked, ...params, ...(midi === undefined ? {} : { midi }) });
}

function bodyRecipe(entry: HitEntry, index: number): Recipe {
  const preset = FACTORY_PRESETS.find((p) => p.name === entry.preset);
  const style = entry.style ?? preset?.style ?? 'acid';
  const base = preset?.recipe ?? styleStart(style, STYLES[style].midi);
  const source = inTurn<SourceKind>(entry.source, index);
  return source ? makeRecipe({ ...base, source }) : base;
}

export function makeSet(set: SoundSet, waves?: Map<string, string[]>): MakeResult {
  const made: Made[] = [];
  const notes: MakeResult['notes'] = [];

  set.sounds.forEach((entry, e) => {
    const note = (message: string) => notes.push({ entry: e, message });
    const entrySeed = mixSeed(set.seed, e + 1);
    const kept: Profile[][] = [];
    let files: string[] = [];
    let wanted: number;

    if ('hits' in entry) {
      wanted = entry.count * (entry.hits === 'kit' ? SHOT_KINDS.length : 1);
    } else {
      if (entry.wave !== undefined) {
        files = waves?.get(`sounds[${e}]`) ?? [];
        if (files.length === 0) {
          note('No waves were loaded for this entry.');
          return;
        }
      } else if (entry.formula !== undefined) {
        const own = formulaOwn(entry.formula);
        if (own === null) {
          note('The formula makes no sound.');
          return;
        }
        files = [own];
      }
      wanted = entry.count ?? Math.min(MAX_ENTRY_COUNT, files.length);
      if (entry.count === undefined && files.length > wanted) {
        note(`Only the first ${wanted} of ${files.length} files are used.`);
      }
    }
    if (made.length + wanted > MAX_SET_COUNT) {
      wanted = MAX_SET_COUNT - made.length;
      note(`A set makes at most ${MAX_SET_COUNT} sounds.`);
    }

    const target =
      entry.distinct ??
      (entry.amount === 'none' ? 0 : entry.amount === 'nudge' ? NUDGE_DISTINCT : DISTINCT);
    // A `distinct` the entry sets is strict; otherwise it is only what to aim for.
    const floor = entry.amount === 'nudge' ? NUDGE_FLOOR : FLOOR;
    const enough = entry.amount === 'nudge' ? NUDGE_FALLBACK_CANDIDATES : FALLBACK_CANDIDATES;
    const isOutside = (profile: Profile): boolean =>
      MEASURE_IDS.some((id) => {
        const limits = entry.keep?.[id];
        return limits !== undefined && (profile[id] < limits[0] || profile[id] > limits[1]);
      });

    let count = 0;
    let close = 0;
    let failure: Reason | undefined;
    for (let slot = 0; slot < wanted; slot++) {
      const slotSeed = mixSeed(entrySeed, slot);
      const name = `${entry.name} ${String(slot + 1).padStart(2, '0')}`;
      // In a kit, a hit is only compared with those of its own kind.
      const group = 'hits' in entry && entry.hits === 'kit' ? slot % SHOT_KINDS.length : 0;
      const others = kept[group] ?? [];
      kept[group] = others;
      let found = false;
      let best: { made: Made; profile: Profile; nearest: number } | undefined;
      const reasons: Reason[] = [];
      const keepSound = (sound: Made, profile: Profile) => {
        made.push(sound);
        others.push(profile);
        count++;
        found = true;
      };
      const hasFallback = () =>
        entry.distinct === undefined && best !== undefined && best.nearest > floor;
      for (let attempt = 0; attempt < CANDIDATES && !found; attempt++) {
        if (attempt >= enough && hasFallback()) break;
        const seed = mixSeed(slotSeed, attempt);
        const place = { entry: e, index: slot, name };
        let candidate: Made;
        let profile: Profile;
        if ('hits' in entry) {
          const kind = entry.hits === 'kit' ? SHOT_KINDS[slot % SHOT_KINDS.length]! : entry.hits;
          const shot = hitShot(entry, kind, seed);
          const recipe = bodyRecipe(entry, slot);
          profile = profileHit(shot, recipe);
          if (!(profile.crest > 0)) {
            reasons.push('unusable');
            continue;
          }
          candidate = { kind: 'hit', ...place, shot, recipe };
        } else {
          const own = files.length > 0 ? files[slot % files.length]! : null;
          const sound = waveSound(entry, entry.midi ?? defaultNote(entry), own, slot, seed);
          if (!isUsable(sound.recipe)) {
            reasons.push('unusable');
            continue;
          }
          profile = profileWave(sound);
          candidate = { kind: 'wave', ...place, sound, octaves: entry.octaves ?? false };
        }
        if (isOutside(profile)) {
          reasons.push('keep');
          continue;
        }
        const nearest = Math.min(...others.map((other) => difference(profile, other)));
        if (nearest >= target) keepSound(candidate, profile);
        else {
          reasons.push('alike');
          if (!best || nearest > best.nearest) best = { made: candidate, profile, nearest };
        }
      }
      if (!found && hasFallback()) {
        keepSound(best!.made, best!.profile);
        close++;
      }
      if (found) continue;
      failure = reasons.at(-1)!;
      // Each file is a sound of its own, so one that fails does not end the others.
      if (!('wave' in entry)) break;
    }
    if (close > 0 && entry.amount !== 'nudge') {
      note(
        `${close} of ${count} are close to another one. Use "wild", widen a range or set "distinct" for more variety.`,
      );
    }
    if (failure) note(`Made ${count} of ${wanted}: ${REASONS[failure]}`);
  });

  return { made, notes };
}
