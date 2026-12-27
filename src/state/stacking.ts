import { createEffect, createMemo, createSignal } from 'solid-js';
import type { Player } from '../audio/player.ts';
import { createStackRenderer } from '../audio/stack-renderer.ts';
import type { Recipe } from '../model/recipe.ts';
import type { Stack } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import type { Sound, Table } from '../model/table.ts';

export type View = 'wave' | 'table' | 'loop';

type StackData = Parameters<Parameters<typeof createStackRenderer>[0]>[0];

export interface StackingDeps {
  player: Player;
  recipe(): Recipe;
  style(): StyleId;
  table(): Table;
  stack(): Stack;
  moving(): boolean;
  stacked(): boolean;
}

export function createStacking(deps: StackingDeps) {
  const { player } = deps;
  const [data, setData] = createSignal<StackData | null>(null);
  const [chosen, setView] = createSignal<View>('table');
  let wanted = false;
  let pending = false;
  let ready: (() => void) | null = null;

  const renderer = createStackRenderer((next) => {
    if (!wanted) return;
    setData(() => next);
    player.setLong(next);
    pending = false;
    const call = ready;
    ready = null;
    call?.();
  });

  const request = createMemo<Sound | null>(() => {
    if (!deps.stacked()) return null;
    return { recipe: deps.recipe(), style: deps.style(), table: deps.table(), stack: deps.stack() };
  });

  createEffect(
    () => request(),
    (next) => {
      wanted = next !== null;
      pending = wanted;
      if (next) {
        renderer.request(next);
        return;
      }
      ready = null;
      renderer.cancel();
      setData(null);
      player.setLong(null);
    },
  );

  const views = createMemo((): readonly View[] => [
    ...(deps.moving() ? (['table'] as const) : []),
    'wave',
    ...(deps.stacked() ? (['loop'] as const) : []),
  ]);
  // The chosen view is kept, so it comes back when it is available again.
  const view = createMemo<View>(() => {
    const available = views();
    const wish = chosen();
    if (available.includes(wish)) return wish;
    if (available.includes('loop')) return 'loop';
    return available.includes('table') ? 'table' : 'wave';
  });
  const loopPeaks = createMemo(() => (request() ? (data()?.peaks ?? null) : null));

  /** Calls back when the player holds the latest sound; null forgets a waiting call. */
  function whenReady(call: (() => void) | null) {
    ready = pending ? call : null;
    if (!pending) call?.();
  }

  return { views, view, setView, loopPeaks, whenReady };
}
