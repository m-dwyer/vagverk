import { createMemo, createSignal, flush } from 'solid-js';
import { synthesise } from '../dsp/fft.ts';
import type { Tone } from '../dsp/render.ts';
import { peakNormalise } from '../dsp/sources.ts';
import { fileStem } from '../export/naming.ts';
import type { PackItem } from '../export/pack.ts';
import { elektronNote } from '../model/pitch.ts';
import type { RandomAmount } from '../model/randomise.ts';
import { variations } from '../model/randomise.ts';
import type { LockId, Recipe } from '../model/recipe.ts';
import { NO_STACK } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { NO_TABLE } from '../model/table.ts';
import { defaultPresetName, serialisePresets } from './presets.ts';

export interface VariationItem {
  readonly id: number;
  readonly recipe: Recipe;
  readonly stem: string;
  readonly path: string;
  readonly picked: boolean;
}

export interface VariationDeps {
  start(): { recipe: Recipe; style: StyleId; amount: RandomAmount; locks: readonly LockId[] };
  toneOf(recipe: Recipe): Tone;
  sounding(): number | null;
  play(midi: number): void;
  stop(): void;
  use(recipe: Recipe): void;
  exportPack(items: readonly PackItem[], label: string, presetsJson: string): void;
  exportChain(recipes: readonly Recipe[]): void;
}

const COUNT = 12;
const PATH_POINTS = 64;

function wavePath(tone: Tone): string {
  const wave = peakNormalise(synthesise(tone.spectrum, PATH_POINTS));
  let path = '';
  for (let i = 0; i <= PATH_POINTS; i++) {
    const value = wave[i % PATH_POINTS]!;
    path += `${i === 0 ? 'M' : 'L'}${i} ${(16 - value * 14).toFixed(2)}`;
  }
  return path;
}

export function createVariations(deps: VariationDeps) {
  const [items, setItems] = createSignal<VariationItem[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [auditionId, setAuditionId] = createSignal<number | null>(null);
  const auditioned = createMemo(
    () => items().find((item) => item.id === auditionId())?.recipe ?? null,
  );
  // Kept beside the signal, so that an edit right after a change of audition starts from the
  // right sound.
  let pending: Recipe | null = null;
  function hold(item: VariationItem | null) {
    pending = item?.recipe ?? null;
    setAuditionId(item?.id ?? null);
  }
  // Kept tiles can outlive a style change, so each remembers the style it was made in.
  const styles = new WeakMap<Recipe, StyleId>();
  let nextId = 1;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    setBusy(false);
  }

  function make() {
    cancel();
    const { recipe, style, amount, locks } = deps.start();
    const kept = items().filter((item) => item.picked);
    if (!kept.some((item) => item.id === auditionId())) hold(null);
    setItems(kept);
    let remaining = COUNT - kept.length;
    if (remaining <= 0) return;
    setBusy(true);

    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const generator = variations(recipe, { amount, style, seed, locks: new Set(locks) }, remaining);
    const step = () => {
      const next = generator.next();
      if (next.done) {
        setBusy(false);
        return;
      }
      const made = next.value;
      styles.set(made, style);
      const item: VariationItem = {
        id: nextId++,
        recipe: made,
        stem: fileStem(made),
        path: wavePath(deps.toneOf(made)),
        picked: false,
      };
      setItems((list) => [...list, item]);
      remaining -= 1;
      if (remaining > 0) timer = setTimeout(step, 0);
      else setBusy(false);
    };
    timer = setTimeout(step, 0);
  }

  function audition(id: number | null) {
    if (id === null) {
      hold(null);
      return;
    }
    if (id === auditionId()) {
      hold(null);
      deps.stop();
      return;
    }
    const item = items().find((i) => i.id === id);
    if (!item) return;
    hold(item);
    if (deps.sounding() === null) {
      // The player must hold this sound before the note starts.
      flush();
      deps.play(item.recipe.midi);
    }
  }

  // The picked tiles, or all of them when none are picked.
  function exportable(): VariationItem[] {
    const picked = items().filter((item) => item.picked);
    return picked.length > 0 ? picked : items();
  }

  return {
    items,
    busy,
    auditionId,
    auditioned,
    pending: () => pending,
    make,
    audition,
    togglePick(id: number) {
      setItems((list) =>
        list.map((item) => (item.id === id ? { ...item, picked: !item.picked } : item)),
      );
    },
    pickAll(on: boolean) {
      setItems((list) => list.map((item) => ({ ...item, picked: on })));
    },
    use(id: number) {
      const item = items().find((i) => i.id === id);
      if (item) deps.use(item.recipe);
    },
    close() {
      cancel();
      hold(null);
      setItems([]);
    },
    exportChain() {
      const chosen = exportable();
      if (chosen.length > 0) deps.exportChain(chosen.map((item) => item.recipe));
    },
    exportPicked() {
      const chosen = exportable();
      const first = chosen[0];
      if (!first) return;
      const createdAt = Date.now();
      const presets = chosen.map((item) => ({
        id: `${createdAt.toString(36)}-${item.id}`,
        name: defaultPresetName(item.recipe),
        tags: [],
        favourite: false,
        createdAt,
        style: styles.get(item.recipe)!,
        recipe: item.recipe,
        locks: [],
        table: NO_TABLE,
        stack: NO_STACK,
        shot: null,
      }));
      deps.exportPack(
        chosen.map((item) => ({ recipe: item.recipe })),
        `${styles.get(first.recipe)}-${elektronNote(first.recipe.midi)}`,
        serialisePresets(presets),
      );
    },
  };
}
