export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  readonly gestureBase: T | null;
}

export const HISTORY_LIMIT = 200;

function trim<T>(past: readonly T[]): readonly T[] {
  return past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past;
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], gestureBase: null };
}

export function commit<T>(h: History<T>, next: T): History<T> {
  const ended = endGesture(h);
  if (next === ended.present) return ended;
  return {
    past: trim([...ended.past, ended.present]),
    present: next,
    future: [],
    gestureBase: null,
  };
}

export function preview<T>(h: History<T>, next: T): History<T> {
  return { ...h, present: next, gestureBase: h.gestureBase ?? h.present };
}

export function amend<T>(h: History<T>, next: T): History<T> {
  return { ...h, present: next };
}

export function endGesture<T>(h: History<T>): History<T> {
  if (h.gestureBase === null) return h;
  if (h.present === h.gestureBase) return { ...h, gestureBase: null };
  return {
    past: trim([...h.past, h.gestureBase]),
    present: h.present,
    future: [],
    gestureBase: null,
  };
}

export function undo<T>(h: History<T>): History<T> {
  const ended = endGesture(h);
  if (ended.past.length === 0) return ended;
  return {
    past: ended.past.slice(0, -1),
    present: ended.past[ended.past.length - 1] as T,
    future: [ended.present, ...ended.future],
    gestureBase: null,
  };
}

export function redo<T>(h: History<T>): History<T> {
  const ended = endGesture(h);
  if (ended.future.length === 0) return ended;
  return {
    past: trim([...ended.past, ended.present]),
    present: ended.future[0] as T,
    future: ended.future.slice(1),
    gestureBase: null,
  };
}

export function canUndo<T>(h: History<T>): boolean {
  return h.past.length > 0 || (h.gestureBase !== null && h.present !== h.gestureBase);
}

export function canRedo<T>(h: History<T>): boolean {
  return h.future.length > 0;
}
