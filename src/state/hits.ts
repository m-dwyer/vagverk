import { createMemo, createSignal } from 'solid-js';
import type { Player } from '../audio/player.ts';
import { mixSeed } from '../dsp/rng.ts';
import { renderShot, shotPeaks } from '../dsp/shot.ts';
import type { ExportJob } from '../export/run.ts';
import { shotSetup, shotStem } from '../export/shot.ts';
import type { ExportFormat } from '../export/targets.ts';
import { formatSummary, TARGETS } from '../export/targets.ts';
import type { RandomAmount } from '../model/randomise.ts';
import type { Recipe } from '../model/recipe.ts';
import { makeRecipe } from '../model/recipe.ts';
import type { Shot, ShotKind } from '../model/shot.ts';
import { makeShot, randomShot, SHOT_DEFAULTS, SHOT_RANGES, shotKit } from '../model/shot.ts';
import type { ExportChoice } from './studio.ts';

export interface KitItem {
  readonly id: number;
  readonly shot: Shot;
  readonly stem: string;
  readonly path: string;
  readonly picked: boolean;
}

export interface HitDeps {
  player: Player;
  // Whether the page is showing hits; nothing is rendered ahead of time otherwise.
  active(): boolean;
  shot(): Shot;
  recipe(): Recipe;
  amount(): RandomAmount;
  exportChoice(): ExportChoice;
  customFormat(): ExportFormat;
  use(shot: Shot): void;
  run(job: ExportJob): void;
}

const SAMPLE_RATE = 48000;
const PEAK_COLUMNS = 480;
const PATH_COLUMNS = 64;
const MORE_COUNT = 12;
// A sine body ignores the recipe, so one stand-in keeps wave edits from rendering the hit again.
const NO_BODY = makeRecipe();

/** The kind's starting settings, keeping the body, and the pitch as far as the kind allows. */
export function shotOfKind(shot: Shot, kind: ShotKind): Shot {
  const [low, high] = SHOT_RANGES[kind].midi;
  return makeShot({
    ...shot,
    ...SHOT_DEFAULTS[kind],
    kind,
    body: shot.body,
    midi: Math.min(high, Math.max(low, shot.midi)),
  });
}

/** An SVG path in a 0 0 64 32 box, from min and max pairs. */
export function peakPath(peaks: ArrayLike<number>): string {
  const columns = Math.floor(peaks.length / 2);
  let path = '';
  for (let i = 0; i < columns; i++) {
    const x = (((i + 0.5) * PATH_COLUMNS) / columns).toFixed(2);
    const top = (16 - peaks[2 * i + 1]! * 14).toFixed(2);
    const bottom = (16 - peaks[2 * i]! * 14).toFixed(2);
    path += `${i === 0 ? 'M' : 'L'}${x} ${top}L${x} ${bottom}`;
  }
  return path;
}

/** `Kick hard 7F3A`, from a hit's file stem. */
export function hitName(stem: string): string {
  const [kind = '', word = '', , hash = ''] = stem.slice(stem.indexOf('_') + 1).split(/[-_]/);
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${word} ${hash}`;
}

export function createHits(deps: HitDeps) {
  const { player } = deps;
  const body = createMemo(() => (deps.shot().body === 'sound' ? deps.recipe() : NO_BODY));
  const samples = createMemo(() =>
    deps.active() ? renderShot(deps.shot(), body(), SAMPLE_RATE) : null,
  );
  const peaks = createMemo(() => {
    const current = samples();
    return current ? shotPeaks(current, PEAK_COLUMNS) : null;
  });
  const seconds = createMemo(() => (samples()?.length ?? 0) / SAMPLE_RATE);
  const stem = createMemo(() => shotStem(deps.shot(), deps.recipe()));

  const [items, setItems] = createSignal<KitItem[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [playingId, setPlayingId] = createSignal<number | null>(null);
  const [made, setMade] = createSignal(0);
  let nextId = 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let playTimer: ReturnType<typeof setTimeout> | undefined;

  function quiet() {
    clearTimeout(playTimer);
    setPlayingId(null);
  }

  /** Plays the current hit, at another pitch when one is given. */
  function play(midi?: number) {
    const shot = deps.shot();
    const other = midi !== undefined && midi !== shot.midi;
    const current = other ? null : samples();
    quiet();
    player.playShot(
      current ?? renderShot(other ? makeShot({ ...shot, midi }) : shot, body(), SAMPLE_RATE),
    );
  }

  function cancel() {
    clearTimeout(timer);
    setBusy(false);
  }

  function make(which: 'kit' | 'more') {
    cancel();
    setMade((count) => count + 1);
    const base = deps.shot();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const kept = items().filter((item) => item.picked);
    if (!kept.some((item) => item.id === playingId())) quiet();
    setItems(kept);
    const wanted =
      which === 'kit'
        ? shotKit(seed, base).filter((shot) => !kept.some((item) => item.shot.kind === shot.kind))
        : Array.from({ length: Math.max(0, MORE_COUNT - kept.length) }, (_, i) =>
            randomShot(base, mixSeed(seed, i), deps.amount()),
          );
    if (wanted.length === 0) return;
    setBusy(true);

    let index = 0;
    const step = () => {
      const shot = wanted[index]!;
      const recipe = deps.recipe();
      const item: KitItem = {
        id: nextId++,
        shot,
        stem: shotStem(shot, recipe),
        path: peakPath(shotPeaks(renderShot(shot, recipe, SAMPLE_RATE), PATH_COLUMNS)),
        picked: false,
      };
      setItems((list) => [...list, item]);
      index += 1;
      if (index < wanted.length) timer = setTimeout(step, 0);
      else setBusy(false);
    };
    timer = setTimeout(step, 0);
  }

  // The picked tiles, or all of them when none are picked.
  function exportKit(chain: boolean) {
    const picked = items().filter((item) => item.picked);
    const chosen = picked.length > 0 ? picked : items();
    if (chosen.length === 0) return;
    deps.run({
      kind: 'kit',
      shots: chosen.map((item) => item.shot),
      recipe: deps.recipe(),
      chain,
      target: deps.exportChoice(),
      custom: deps.customFormat(),
    });
  }

  return {
    play,
    stop() {
      quiet();
      player.stopShot();
    },
    peaks,
    seconds,
    stem,
    fileName(): string {
      return deps.exportChoice() === 'both' ? `vagverk_${stem()}.zip` : `${stem()}.wav`;
    },
    summaries(): { label: string; text: string }[] {
      const choice = deps.exportChoice();
      const targets: readonly Exclude<ExportChoice, 'both'>[] =
        choice === 'both' ? ['digitakt2', 'tonverk'] : [choice];
      return targets.map((target) =>
        target === 'custom'
          ? { label: 'Custom', text: formatSummary({ ...deps.customFormat(), channels: 1 }) }
          : { label: TARGETS[target].label, text: formatSummary(TARGETS[target].format) },
      );
    },
    setup(target: 'digitakt2' | 'tonverk'): readonly string[] {
      return shotSetup(target);
    },
    exportNow() {
      deps.run({
        kind: 'shot',
        shot: deps.shot(),
        recipe: deps.recipe(),
        target: deps.exportChoice(),
        custom: deps.customFormat(),
      });
    },
    kit: {
      items,
      busy,
      made,
      playingId,
      make(which: 'kit' | 'more') {
        make(which);
      },
      togglePick(id: number) {
        setItems((list) =>
          list.map((item) => (item.id === id ? { ...item, picked: !item.picked } : item)),
        );
      },
      play(id: number) {
        const item = items().find((i) => i.id === id);
        if (!item) return;
        const rendered = renderShot(item.shot, deps.recipe(), SAMPLE_RATE);
        quiet();
        setPlayingId(id);
        player.playShot(rendered);
        playTimer = setTimeout(() => setPlayingId(null), (rendered.length / SAMPLE_RATE) * 1000);
      },
      use(id: number) {
        const item = items().find((i) => i.id === id);
        if (item) deps.use(item.shot);
      },
      close() {
        cancel();
        quiet();
        setItems([]);
      },
      exportPicked() {
        exportKit(false);
      },
      exportChain() {
        exportKit(true);
      },
    },
  };
}
