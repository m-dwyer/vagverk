import type { Recipe } from '../model/recipe.ts';
import { makeRecipe } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { makeShot, SHOT_PARAMS } from '../model/shot.ts';
import type { Stack } from '../model/stack.ts';
import { makeStack } from '../model/stack.ts';
import type { Table } from '../model/table.ts';
import { endSound, isMoving, makeTable } from '../model/table.ts';
import type { Doc } from './studio.ts';

export type Side = 'start' | 'end';

// An automatic end is a new object every time, so identity cannot tell whether anything changed.
function same(a: Recipe, b: Recipe): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function atMidi(recipe: Recipe, midi: number): Recipe {
  if (recipe.midi === midi) return recipe;
  return makeRecipe({ ...recipe, midi, layers: [...recipe.layers], pins: [...recipe.pins] });
}

export function activeRecipe(doc: Doc, side: Side): Recipe {
  return side === 'end' ? endSound(doc.recipe, doc.style, doc.table) : doc.recipe;
}

export function writeActive(doc: Doc, side: Side, recipe: Recipe): Doc {
  if (same(recipe, activeRecipe(doc, side))) return doc;
  return side === 'end' ? { ...doc, table: { ...doc.table, end: recipe } } : { ...doc, recipe };
}

/** The document as it would be if an auditioned variation were used now. */
export function adopt(doc: Doc, side: Side, chosen: Recipe | null): Doc {
  return chosen ? { ...writeActive(doc, side, chosen), presetName: null } : doc;
}

export function writeTable(doc: Doc, patch: Partial<Table>): Doc {
  const old = doc.table;
  const table = makeTable({ ...old, ...patch });
  const unchanged =
    table.motion === old.motion &&
    table.waves === old.waves &&
    table.path === old.path &&
    table.curve === old.curve &&
    table.morph === old.morph &&
    (patch.end === undefined || patch.end === old.end);
  return unchanged ? doc : { ...doc, table };
}

export function writeStack(doc: Doc, patch: Partial<Stack>): Doc {
  const old = doc.stack;
  const stack = makeStack({ ...old, ...patch });
  const unchanged = (Object.keys(stack) as (keyof Stack)[]).every((key) => stack[key] === old[key]);
  return unchanged ? doc : { ...doc, stack };
}

export function sameShot(a: Shot, b: Shot): boolean {
  return (
    a === b ||
    (a.seed === b.seed &&
      a.kind === b.kind &&
      a.midi === b.midi &&
      a.body === b.body &&
      SHOT_PARAMS.every((id) => a[id] === b[id]))
  );
}

export function writeShot(doc: Doc, patch: Partial<Shot>): Doc {
  const shot = makeShot({ ...doc.shot, ...patch });
  return sameShot(shot, doc.shot) ? doc : { ...doc, shot };
}

export function writeMidi(doc: Doc, midi: number): Doc {
  const recipe = atMidi(doc.recipe, midi);
  const end = doc.table.end && atMidi(doc.table.end, midi);
  if (recipe === doc.recipe && end === doc.table.end) return doc;
  return { ...doc, recipe, table: end === doc.table.end ? doc.table : { ...doc.table, end } };
}

export function swapEnds(doc: Doc): Doc {
  const end = activeRecipe(doc, 'end');
  if (same(end, doc.recipe)) return doc;
  return { ...doc, recipe: end, table: { ...doc.table, end: doc.recipe } };
}

export function copyStartToEnd(doc: Doc): Doc {
  const { table, recipe } = doc;
  if (isMoving(table) && table.end && same(table.end, recipe)) return doc;
  const motion = isMoving(table) ? table.motion : 1;
  return { ...doc, table: { ...table, motion, end: recipe } };
}

export function automaticEnd(doc: Doc): Doc {
  return doc.table.end === null ? doc : { ...doc, table: { ...doc.table, end: null } };
}
