import { AMOUNT_IDS, BODIES, MEASURE_IDS } from '../src/batch/set.ts';
import { shotSetup } from '../src/export/shot.ts';
import { DEFAULT_CUSTOM, formatSummary, loopSetup, TARGETS } from '../src/export/targets.ts';
import { FORMULA_EXAMPLES } from '../src/model/formula.ts';
import { FX_FITS } from '../src/model/fx-fit.ts';
import { displayNote } from '../src/model/pitch.ts';
import type { MacroId, ParamId } from '../src/model/recipe.ts';
import {
  MACRO_DEFAULTS,
  MACRO_IDS,
  MIDI_MAX,
  MIDI_MIN,
  PARAM_IDS,
  PARAM_SPECS,
  STANDARD_SOURCES,
} from '../src/model/recipe.ts';
import type { ShotParam } from '../src/model/shot.ts';
import {
  FACTORY_SHOTS,
  SHOT_DEFAULTS,
  SHOT_KINDS,
  SHOT_MIDI_MAX,
  SHOT_MIDI_MIN,
  SHOT_PARAMS,
  SHOT_RANGES,
} from '../src/model/shot.ts';
import type { ChordId } from '../src/model/stack.ts';
import { CHORD_IDS, CHORDS, LOOP_SECONDS, SWEEPS } from '../src/model/stack.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES } from '../src/model/styles.ts';
import { MORPHS, PATHS, WAVE_COUNTS } from '../src/model/table.ts';
import { InputError } from './args.ts';

interface Meanings {
  params: Record<ParamId, string>;
  macros: Record<MacroId, string>;
  chords: Record<ChordId, string>;
  hitParams: Record<ShotParam, string>;
  set: Record<string, string>;
}

export const MEANINGS: Meanings = {
  params: {
    colour: "The source's own tone control, such as pulse width, FM depth or vowel.",
    ratio: 'Frequency ratio of the FM and metal sources.',
    asym: 'Skews the wave to one side, adding even harmonics.',
    drive: 'Soft saturation: more harmonics and more grit.',
    fold: 'Wave folding: metallic, vocal-like harmonics.',
    rectify: 'Folds the negative half up, pushing energy an octave higher.',
    tilt: 'Darker below 0, brighter above.',
    oddEven: 'Above 0 removes even harmonics (hollow), below 0 removes odd ones.',
    comb: 'Depth of evenly spaced notches in the harmonics.',
    combSpacing: 'Harmonics between one comb notch and the next.',
    cutoff: 'Low-pass filter; 1 is fully open.',
    reso: 'Peak at the low-pass cutoff; needs cutoff below 1.',
    scatter: 'Randomises phases: same tone, different shape.',
    sub: 'Extra weight on the fundamental.',
    bits: 'Bit crush.',
    rate: 'Sample rate crush.',
    bend: 'Squeezes one half of the cycle and stretches the other.',
    sync: 'Hard sync sweep sound.',
    clip: 'Hard clipping.',
    stretch: 'Spreads harmonics apart, towards bell-like tones.',
    formant: 'Depth of a vocal resonance.',
    formantFreq: 'Pitch of that resonance.',
  },
  macros: {
    bright: 'Darker below 0.5, brighter above.',
    dirt: 'Adds drive, then fold and bit crush.',
    body: 'Less or more weight on the fundamental.',
    twist: "Moves the source's colour down or up.",
  },
  chords: {
    none: 'One note.',
    octave: 'The note and its octave.',
    fifth: 'The note and the fifth above.',
    power: 'Fifth and octave.',
    minor: 'Minor triad.',
    major: 'Major triad.',
    sus4: 'Suspended fourth.',
    min7: 'Minor seventh.',
    maj7: 'Major seventh.',
    min9: 'Minor ninth.',
  },
  hitParams: {
    sweep: 'How far the pitch (or the noise filter) falls at the start.',
    snap: 'How fast and sharp that start is.',
    decay: 'Length of the tail.',
    tone: 'Brightness.',
    noise: 'Balance of noise against the pitched body.',
    drive: 'Saturation.',
    crush: 'Bit and rate reduction.',
  },
  set: {
    name: 'Name of the set, or of an entry; sounds are numbered after their entry.',
    target: 'digitakt2, tonverk, both or custom.',
    seed: 'Same set and seed give the same sounds.',
    midi: "Note as a MIDI number; replaces key and octave. With no pitch named, waves take the preset's note, else the style's; a wave or formula with neither takes C3.",
    key: 'C, C#, Db ... B. For the set, hits only follow the key, and only kick, tom, zap and perc.',
    octave: "Elektron numbering: MIDI 60 is C5. The set's octave does not move hits.",
    sounds: 'The list of entries.',
    count: 'Sounds to make from the entry, 1 to 200 (1000 per set).',
    style: "Where randomising goes; defaults to the preset's style, else acid.",
    preset: 'A factory preset to start from.',
    amount: 'none, nudge, mutate (default) or wild.',
    source: 'Oscillator source; a list is taken in turn.',
    macros: 'Fixed macro values, or [low, high] ranges.',
    params: 'Fixed param values, or [low, high] ranges.',
    lock: 'Params that randomising leaves alone.',
    motion: 'How far the sound travels over a table or loop; 0 is still.',
    path: 'forward or return.',
    waves: 'Waves in a moving table.',
    morph: 'sweep or blend.',
    thick: 'Detuned voices, 0 to 1; above 0 makes a stereo loop.',
    chord: 'Chord in a loop; a list is taken in turn.',
    seconds: 'Loop length.',
    detune: 'How far the voices are apart.',
    width: 'Stereo spread.',
    wander: 'Slow drift in pitch and level.',
    sweeps: 'There-and-back trips through the movement per loop.',
    fit: 'Shape the sound to suit an effect.',
    formula: 'A wave written as a formula of x (phase) and m (movement).',
    wave: 'A WAV file, folder or list to take waves from, relative to the set file.',
    wavetable: 'Keep the imported recording as a moving wavetable.',
    octaves:
      'Also write a multi-sampled instrument, one file per octave (Tonverk). Without thick or chord it has no movement.',
    keep: 'Only keep sounds whose measures fall in these ranges.',
    distinct: 'Strict minimum difference between sounds of one entry when set (aimed for if not).',
    hits: 'A hit kind, or kit for one of each.',
    body: 'sine or sound: what the pitched body of a hit plays.',
    chain:
      'Also write one chained file per device, of hits or single waves; sounds that move or are loops are left out.',
  },
};

export const TOPICS = [
  'styles',
  'sources',
  'params',
  'macros',
  'chords',
  'fits',
  'hits',
  'presets',
  'targets',
  'set',
] as const;
export type Topic = (typeof TOPICS)[number];

function note(midi: number): string {
  return `${displayNote(midi)} (MIDI ${midi})`;
}

const BUILDERS: Record<Topic, () => unknown> = {
  styles: () =>
    STYLE_IDS.map((id) => {
      const { blurb, midi, sources, ranges } = STYLES[id];
      return { id, blurb, note: note(midi), sources, ranges };
    }),
  sources: () => STANDARD_SOURCES,
  params: () => PARAM_IDS.map((id) => ({ id, ...PARAM_SPECS[id], meaning: MEANINGS.params[id] })),
  macros: () =>
    MACRO_IDS.map((id) => ({
      id,
      min: 0,
      max: 1,
      default: MACRO_DEFAULTS[id],
      meaning: MEANINGS.macros[id],
    })),
  chords: () =>
    CHORD_IDS.map((id) => ({ id, semitones: CHORDS[id], meaning: MEANINGS.chords[id] })),
  fits: () => FX_FITS.map(({ id, label, hint }) => ({ id, label, meaning: hint })),
  hits: () => ({
    kinds: SHOT_KINDS.map((kind) => ({
      kind,
      note: note(SHOT_DEFAULTS[kind].midi!),
      defaults: SHOT_DEFAULTS[kind],
      ranges: SHOT_RANGES[kind],
    })),
    params: SHOT_PARAMS.map((id) => ({ id, min: 0, max: 1, meaning: MEANINGS.hitParams[id] })),
    presets: FACTORY_SHOTS.map(({ name, shot }) => ({ name, kind: shot.kind })),
  }),
  presets: () =>
    FACTORY_PRESETS.map(({ name, style, recipe }) => ({
      name,
      style,
      source: recipe.source,
    })),
  targets: () => [
    ...(['digitakt2', 'tonverk'] as const).map((id) => ({
      id,
      label: TARGETS[id].label,
      format: formatSummary(TARGETS[id].format),
      setup: TARGETS[id].setup,
      loopSetup: loopSetup(id),
      tableSetup: TARGETS[id].tableSetup,
      hitSetup: shotSetup(id),
    })),
    { id: 'both', label: 'Digitakt II and Tonverk' },
    { id: 'custom', label: 'Custom', format: formatSummary(DEFAULT_CUSTOM) },
  ],
  set: () => ({
    fields: MEANINGS.set,
    notes: {
      midi: `${MIDI_MIN} to ${MIDI_MAX}; hits ${SHOT_MIDI_MIN} to ${SHOT_MIDI_MAX}.`,
      ranges: 'macros, params, motion, thick, detune, width and wander also take [low, high].',
      fields: 'All fields but sounds are optional.',
    },
    amounts: AMOUNT_IDS,
    bodies: BODIES,
    paths: PATHS,
    morphs: MORPHS,
    waves: WAVE_COUNTS,
    seconds: LOOP_SECONDS,
    sweeps: SWEEPS,
    keep: MEASURE_IDS,
    formulas: FORMULA_EXAMPLES,
  }),
};

export function describeData(topic: string | null): Record<string, unknown> {
  if (topic === null) {
    return Object.fromEntries(TOPICS.map((id) => [id, BUILDERS[id]()]));
  }
  const found = TOPICS.find((id) => id === topic);
  if (!found) throw new InputError(`Unknown topic "${topic}". Use ${TOPICS.join(', ')}.`);
  return { [found]: BUILDERS[found]() };
}

function inline(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}

function lines(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item !== 'object' || item === null) return `  ${String(item)}`;
      return `  ${Object.entries(item)
        .map(([key, v]) => `${key}=${inline(v)}`)
        .join('  ')}`;
    });
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, v]) =>
    typeof v === 'object' && v !== null ? [` ${key}`, ...lines(v)] : [`  ${key}: ${String(v)}`],
  );
}

export function describeText(topic: string | null): string {
  return Object.entries(describeData(topic))
    .flatMap(([name, value]) => [name, ...lines(value), ''])
    .join('\n')
    .trimEnd();
}
