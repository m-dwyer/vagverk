import { describe, expect, it } from 'vitest';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot } from '../src/model/shot.ts';
import { NO_STACK } from '../src/model/stack.ts';
import { styleStart } from '../src/model/styles.ts';
import { autoEnd, makeTable } from '../src/model/table.ts';
import {
  activeRecipe,
  adopt,
  automaticEnd,
  copyStartToEnd,
  swapEnds,
  writeActive,
  writeMidi,
  writeStack,
} from '../src/state/sides.ts';
import type { Doc } from '../src/state/studio.ts';

const start = styleStart('acid', 36);
const doc: Doc = {
  recipe: start,
  style: 'acid',
  presetName: null,
  locks: [],
  table: makeTable({ motion: 0.5 }),
  stack: NO_STACK,
  shot: makeShot(),
};
const other = makeRecipe({
  ...start,
  source: start.source === 'sine' ? 'saw' : 'sine',
  layers: [...start.layers],
  pins: [...start.pins],
});

describe('sides', () => {
  it('fixes an automatic end when written, leaving the start alone', () => {
    const next = writeActive(doc, 'end', other);
    expect(next.table.end).toEqual(other);
    expect(next.recipe).toBe(doc.recipe);
    expect(activeRecipe(next, 'end')).toEqual(other);
  });

  it('changes the pitch of both sounds', () => {
    const next = writeMidi(writeActive(doc, 'end', other), 48);
    expect(next.recipe.midi).toBe(48);
    expect(next.table.end?.midi).toBe(48);
  });

  it('returns the original sound after swapping twice', () => {
    const once = swapEnds(doc);
    expect(once.recipe).toEqual(autoEnd(start, 'acid'));
    expect(once.table.end).toEqual(start);
    const twice = swapEnds(once);
    expect(twice.recipe).toEqual(start);
    expect(twice.table.end).toEqual(autoEnd(start, 'acid'));
  });

  it('copies the start to the end and starts the movement', () => {
    const still: Doc = { ...doc, table: makeTable() };
    const next = copyStartToEnd(still);
    expect(next.table.end).toEqual(start);
    expect(next.table.motion).toBe(1);
    expect(copyStartToEnd(doc).table.motion).toBe(0.5);
    expect(copyStartToEnd(next)).toBe(next);
  });

  it('goes back to an automatic end', () => {
    expect(automaticEnd(writeActive(doc, 'end', other)).table.end).toBeNull();
    expect(automaticEnd(doc)).toBe(doc);
  });

  it('returns the same object when writing the same value', () => {
    expect(writeActive(doc, 'start', start)).toBe(doc);
    expect(writeActive(doc, 'end', activeRecipe(doc, 'end'))).toBe(doc);
    expect(writeMidi(doc, start.midi)).toBe(doc);
    expect(writeStack(doc, { thick: 0 })).toBe(doc);
  });

  it('adopts an auditioned sound on the chosen side and drops the preset name', () => {
    const named: Doc = { ...doc, presetName: 'Mine' };
    expect(adopt(named, 'start', null)).toBe(named);
    const first = adopt(named, 'start', other);
    expect(first.recipe).toBe(other);
    expect(first.presetName).toBeNull();
    expect(first.table).toBe(named.table);
    expect(first.stack).toBe(named.stack);
    const last = adopt(named, 'end', other);
    expect(last.recipe).toBe(named.recipe);
    expect(last.table.end).toBe(other);
  });

  it('writes the stack without touching either sound', () => {
    const next = writeStack(doc, { thick: 0.5, chord: 'fifth' });
    expect(next.stack.thick).toBe(0.5);
    expect(next.stack.chord).toBe('fifth');
    expect(next.recipe).toBe(doc.recipe);
    expect(next.table).toBe(doc.table);
    expect(writeActive(next, 'end', other).stack).toBe(next.stack);
  });
});
