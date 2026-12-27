/** Intervals in semitones above the sound's note. */
export const CHORDS = {
  none: [0],
  octave: [0, 12],
  fifth: [0, 7],
  power: [0, 7, 12],
  minor: [0, 3, 7],
  major: [0, 4, 7],
  sus4: [0, 5, 7],
  min7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  min9: [0, 3, 7, 10, 14],
} as const;
export type ChordId = keyof typeof CHORDS;
export const CHORD_IDS: readonly ChordId[] = Object.keys(CHORDS) as ChordId[];

export const LOOP_SECONDS = [1, 2, 4, 8] as const;
export const SWEEPS = [1, 2, 4, 8] as const;

export interface Stack {
  readonly thick: number;
  readonly chord: ChordId;
  readonly voices: number;
  readonly detune: number;
  readonly width: number;
  readonly wander: number;
  readonly seconds: (typeof LOOP_SECONDS)[number];
  /** There-and-back trips through the movement per loop. */
  readonly sweeps: (typeof SWEEPS)[number];
}

export const NO_STACK: Stack = {
  thick: 0,
  chord: 'none',
  voices: 7,
  detune: 0.35,
  width: 0.8,
  wander: 0,
  seconds: 2,
  sweeps: 1,
};

function clampOr(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function makeStack(partial: Partial<Stack> = {}): Stack {
  return {
    thick: clampOr(partial.thick, 0, 1, NO_STACK.thick),
    chord: CHORD_IDS.find((id) => id === partial.chord) ?? NO_STACK.chord,
    voices: Math.round(clampOr(partial.voices, 1, 9, NO_STACK.voices)),
    detune: clampOr(partial.detune, 0, 1, NO_STACK.detune),
    width: clampOr(partial.width, 0, 1, NO_STACK.width),
    wander: clampOr(partial.wander, 0, 1, NO_STACK.wander),
    seconds: LOOP_SECONDS.find((seconds) => seconds === partial.seconds) ?? NO_STACK.seconds,
    sweeps: SWEEPS.find((sweeps) => sweeps === partial.sweeps) ?? NO_STACK.sweeps,
  };
}

export function parseStack(value: unknown): Stack {
  if (typeof value !== 'object' || value === null) return NO_STACK;
  // makeStack replaces every field that is not valid.
  return makeStack(value as Partial<Stack>);
}

export function isStacked(stack: Stack): boolean {
  return stack.thick > 0 || stack.chord !== 'none';
}
