import type { ChordId, Stack } from '../model/stack.ts';
import { isStacked } from '../model/stack.ts';
import type { Table } from '../model/table.ts';
import { isMoving } from '../model/table.ts';

/** What is being made. It follows from the sound and is never stored. */
export type Kind = 'single' | 'wavetable' | 'loop';

/** The settings of the kinds left so far. */
export interface LastUsed {
  /** Of the last sound left that moved, for a wavetable. */
  readonly motion?: number;
  readonly loop?: {
    readonly motion: number;
    readonly thick: number;
    readonly chord: ChordId;
  };
}

interface Kinded {
  readonly table: Table;
  readonly stack: Stack;
}

const DEFAULT_MOTION = 0.5;
const DEFAULT_THICK = 0.4;

export function kindOf(table: Table, stack: Stack): Kind {
  if (isStacked(stack)) return 'loop';
  return isMoving(table) ? 'wavetable' : 'single';
}

/** The sound made into another kind, or the same object when it already is one. */
export function withKind<T extends Kinded>(doc: T, kind: Kind, last: LastUsed): T {
  const { table, stack } = doc;
  if (kindOf(table, stack) === kind) return doc;
  let motion = table.motion;
  if (kind === 'single') motion = 0;
  else if (kind === 'wavetable') motion = table.motion || (last.motion ?? DEFAULT_MOTION);
  // A wavetable keeps its own motion on the way to a loop; a single wave has none to keep.
  else if (!isMoving(table)) motion = last.loop?.motion ?? 0;
  const thick = kind === 'loop' ? (last.loop?.thick ?? DEFAULT_THICK) : 0;
  const chord = kind === 'loop' ? (last.loop?.chord ?? 'none') : 'none';
  return {
    ...doc,
    table: motion === table.motion ? table : { ...table, motion },
    stack: thick === stack.thick && chord === stack.chord ? stack : { ...stack, thick, chord },
  };
}

/** Notes the settings of a sound that is about to change kind. */
export function remember({ table, stack }: Kinded, last: LastUsed): LastUsed {
  return {
    ...last,
    ...(isMoving(table) ? { motion: table.motion } : {}),
    ...(isStacked(stack)
      ? { loop: { motion: table.motion, thick: stack.thick, chord: stack.chord } }
      : {}),
  };
}

/** Taking the chord away from a loop with no Thick would leave no loop, so Thick comes up. */
export function keepStacked(stack: Stack, patch: Partial<Stack>): Partial<Stack> {
  const emptied =
    patch.chord === 'none' && stack.chord !== 'none' && (patch.thick ?? stack.thick) === 0;
  return emptied ? { ...patch, thick: DEFAULT_THICK } : patch;
}
