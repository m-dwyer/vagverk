import { describe, expect, it } from 'vitest';
import {
  amend,
  canRedo,
  canUndo,
  commit,
  createHistory,
  endGesture,
  HISTORY_LIMIT,
  preview,
  redo,
  undo,
} from '../src/state/history.ts';

describe('history', () => {
  it('round trips commit, undo and redo', () => {
    const h = commit(commit(createHistory(1), 2), 3);
    const back = undo(h);
    expect(back.present).toBe(2);
    expect(canRedo(back)).toBe(true);
    expect(redo(back).present).toBe(3);
    expect(undo(undo(h)).present).toBe(1);
    expect(canUndo(undo(undo(h)))).toBe(false);
  });

  it('clears the future on commit', () => {
    const h = commit(undo(commit(createHistory(1), 2)), 5);
    expect(h.future).toEqual([]);
    expect(h.present).toBe(5);
  });

  it('makes one undo step from a whole gesture', () => {
    let h = commit(createHistory(0), 1);
    for (let i = 2; i <= 20; i++) h = preview(h, i);
    h = endGesture(h);
    expect(h.past).toEqual([0, 1]);
    expect(undo(h).present).toBe(1);
  });

  it('ends a gesture before undoing', () => {
    let h = commit(createHistory(0), 1);
    h = preview(preview(h, 7), 8);
    const back = undo(h);
    expect(back.present).toBe(1);
    expect(back.gestureBase).toBeNull();
    expect(redo(back).present).toBe(8);
  });

  it('returns the same object from endGesture without a gesture', () => {
    const h = commit(createHistory(0), 1);
    expect(endGesture(h)).toBe(h);
  });

  it('amends the present without touching past, future or gesture', () => {
    const h = preview(undo(commit(commit(createHistory(1), 2), 3)), 7);
    const amended = amend(h, 9);
    expect(amended.present).toBe(9);
    expect(amended.past).toBe(h.past);
    expect(amended.future).toBe(h.future);
    expect(amended.gestureBase).toBe(h.gestureBase);
  });

  it('trims the oldest entries at the limit', () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) h = commit(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(5);
  });

  it('adds no step when a gesture ends where it started', () => {
    let h = commit(createHistory(0), 1);
    h = endGesture(preview(preview(h, 9), 1));
    expect(h.past).toEqual([0]);
    expect(h.gestureBase).toBeNull();
  });
});
