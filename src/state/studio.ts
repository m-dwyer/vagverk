import { createContext, createEffect, createMemo, createSignal } from 'solid-js';
import { createPlayer } from '../audio/player.ts';
import { synthesise } from '../dsp/fft.ts';
import { renderLoop, renderSpectrum } from '../dsp/render.ts';
import { peakNormalise } from '../dsp/sources.ts';
import { download } from '../export/download.ts';
import { fileStem } from '../export/naming.ts';
import type { ExportFile } from '../export/pack.ts';
import { exportBoth, exportSingle } from '../export/pack.ts';
import type { ExportFormat } from '../export/targets.ts';
import { DEFAULT_CUSTOM, TARGETS } from '../export/targets.ts';
import type { RandomAmount } from '../model/randomise.ts';
import { randomise } from '../model/randomise.ts';
import type { MacroId, Recipe, SourceKind } from '../model/recipe.ts';
import { MIDI_MAX, MIDI_MIN, parseRecipe } from '../model/recipe.ts';
import type { StyleId } from '../model/styles.ts';
import { FACTORY_PRESETS, STYLE_IDS, styleStart } from '../model/styles.ts';
import * as history from './history.ts';
import type { KeyValueStore, UserPreset } from './presets.ts';
import {
  loadPresets,
  mergePresets,
  parsePresets,
  SESSION_KEY,
  savePresets,
  serialisePresets,
} from './presets.ts';

export interface Doc {
  readonly recipe: Recipe;
  readonly style: StyleId;
  readonly presetName: string | null;
}

export type ExportChoice = 'digitakt2' | 'tonverk' | 'both' | 'custom';

interface Session {
  doc: Doc;
  exportChoice: ExportChoice;
  customFormat: ExportFormat;
  volume: number;
}

const EXPORT_CHOICES: readonly ExportChoice[] = ['digitakt2', 'tonverk', 'both', 'custom'];
const SAVE_FAILED = "Couldn't save in this browser. Export your presets to keep them.";
const NOTICE_MS = 5000;
const AUTOSAVE_MS = 300;

function parseFormat(value: unknown): ExportFormat {
  if (typeof value !== 'object' || value === null) return DEFAULT_CUSTOM;
  const f = value as Partial<ExportFormat>;
  const valid =
    (f.sampleRate === 44100 || f.sampleRate === 48000 || f.sampleRate === 96000) &&
    (f.format === 'pcm16' || f.format === 'pcm24' || f.format === 'float32') &&
    (f.channels === 1 || f.channels === 2) &&
    (f.level === 'matched' || f.level === 'peak') &&
    typeof f.loopChunk === 'boolean';
  return valid ? (f as ExportFormat) : DEFAULT_CUSTOM;
}

function restoreSession(storage: KeyValueStore): Session {
  let saved: {
    doc?: { recipe?: unknown; style?: unknown; presetName?: unknown };
    exportChoice?: unknown;
    customFormat?: unknown;
    volume?: unknown;
  } = {};
  try {
    saved = JSON.parse(storage.getItem(SESSION_KEY) ?? '{}') ?? {};
  } catch {
    // unreadable or corrupt session: start fresh
  }
  const recipe = parseRecipe(saved.doc?.recipe);
  const style = STYLE_IDS.find((id) => id === saved.doc?.style) ?? 'acid';
  const name = saved.doc?.presetName;
  return {
    doc: recipe
      ? { recipe, style, presetName: typeof name === 'string' ? name : null }
      : { recipe: styleStart('acid', 36), style: 'acid', presetName: null },
    exportChoice: EXPORT_CHOICES.find((c) => c === saved.exportChoice) ?? 'digitakt2',
    customFormat: parseFormat(saved.customFormat),
    volume:
      typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1
        ? saved.volume
        : 0.6,
  };
}

function readPresets(storage: KeyValueStore): UserPreset[] {
  try {
    return loadPresets(storage);
  } catch {
    return [];
  }
}

export function createStudio(storage: KeyValueStore) {
  const session = restoreSession(storage);
  const player = createPlayer();

  const [timeline, setTimeline] = createSignal<history.History<Doc>>(
    history.createHistory(session.doc),
  );
  const [presets, setPresets] = createSignal<UserPreset[]>(readPresets(storage));
  const [exportChoice, setExportChoice] = createSignal<ExportChoice>(session.exportChoice);
  const [customFormat, setCustomFormat] = createSignal<ExportFormat>(session.customFormat);
  const [randomAmount, setRandomAmount] = createSignal<RandomAmount>('mutate');
  const [lockSource, setLockSource] = createSignal(false);
  const [volume, setVolume] = createSignal(session.volume);
  const [notice, setNotice] = createSignal<{ id: number; text: string } | null>(null);
  const [deleted, setDeleted] = createSignal<{
    preset: UserPreset;
    index: number;
    noticeId: number;
  } | null>(null);
  const [sounding, setSounding] = createSignal<number | null>(null);

  const doc = createMemo(() => timeline().present);
  const recipe = createMemo(() => doc().recipe);
  const spectrum = createMemo(() => renderSpectrum(recipe()));
  const loop = createMemo(() => renderLoop(recipe(), 48000, undefined, spectrum()));
  const scopeFrame = createMemo(() => {
    const s = spectrum();
    const harmonics = new Float64Array(48);
    for (let i = 0; i < harmonics.length; i++) {
      harmonics[i] = Math.hypot(s.re[i + 1]!, s.im[i + 1]!);
    }
    const max = Math.max(...harmonics);
    if (max > 0) {
      for (let i = 0; i < harmonics.length; i++) harmonics[i] = harmonics[i]! / max;
    }
    return { wave: peakNormalise(synthesise(s, 512)), harmonics };
  });
  const stem = createMemo(() => fileStem(recipe()));
  const canUndo = createMemo(() => history.canUndo(timeline()));
  const canRedo = createMemo(() => history.canRedo(timeline()));
  const canRestore = createMemo(() => {
    const current = notice();
    return current !== null && current.id === deleted()?.noticeId;
  });

  let noticeCount = 0;
  let saveFailureShown = false;

  function showNotice(text: string): number {
    const id = ++noticeCount;
    setNotice({ id, text });
    return id;
  }

  function reportSaveFailure() {
    if (saveFailureShown) return;
    saveFailureShown = true;
    showNotice(SAVE_FAILED);
  }

  function storePresets(next: UserPreset[]): boolean {
    setPresets(next);
    const stored = savePresets(storage, next);
    if (!stored) showNotice(SAVE_FAILED);
    return stored;
  }

  function edit(change: (present: Doc) => Doc) {
    setTimeline((h) => history.commit(h, change(h.present)));
  }

  function play(midi: number) {
    player.noteOn(midi);
    setSounding(midi);
  }

  function stop() {
    player.noteOff();
    setSounding(null);
  }

  createEffect(
    () => ({ loop: loop(), midi: recipe().midi }),
    (next) => player.setLoop(next.loop.samples, next.loop.plan.cycles, next.midi),
  );

  createEffect(
    () => volume(),
    (value) => player.setVolume(value),
  );

  createEffect(
    () =>
      JSON.stringify({
        doc: doc(),
        exportChoice: exportChoice(),
        customFormat: customFormat(),
        volume: volume(),
      }),
    (json) => {
      const timer = setTimeout(() => {
        try {
          storage.setItem(SESSION_KEY, json);
        } catch {
          reportSaveFailure();
        }
      }, AUTOSAVE_MS);
      return () => clearTimeout(timer);
    },
  );

  createEffect(
    () => notice(),
    (current) => {
      if (!current) return;
      const timer = setTimeout(
        () => setNotice((n) => (n?.id === current.id ? null : n)),
        NOTICE_MS,
      );
      return () => clearTimeout(timer);
    },
  );

  return {
    doc,
    loop,
    scopeFrame,
    canUndo,
    canRedo,
    canRestore,
    presets,
    exportChoice,
    customFormat,
    stem,
    randomAmount,
    lockSource,
    volume,
    notice,
    sounding,
    supported: player.supported,
    phase: () => player.phase(),
    setExportChoice,
    setCustomFormat,
    setRandomAmount,
    setLockSource,
    setVolume,
    play,
    stop,

    setStyle(id: StyleId) {
      edit((d) => ({ recipe: styleStart(id, d.recipe.midi), style: id, presetName: null }));
    },
    setSource(source: SourceKind) {
      edit((d) => (d.recipe.source === source ? d : { ...d, recipe: { ...d.recipe, source } }));
    },
    previewMacro(id: MacroId, value: number) {
      setTimeline((h) => {
        const { recipe: current } = h.present;
        const next = { ...current, macros: { ...current.macros, [id]: value } };
        return history.preview(h, { ...h.present, recipe: next });
      });
    },
    endGesture() {
      setTimeline((h) => history.endGesture(h));
    },
    setMidi(value: number) {
      const midi = Math.min(MIDI_MAX, Math.max(MIDI_MIN, Math.round(value)));
      const note = sounding();
      if (note !== null) play(midi + (note - doc().recipe.midi));
      edit((d) => (d.recipe.midi === midi ? d : { ...d, recipe: { ...d.recipe, midi } }));
    },
    randomiseNow() {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const amount = randomAmount();
      const locked = lockSource();
      edit((d) => ({
        ...d,
        recipe: randomise(d.recipe, { amount, style: d.style, seed, lockSource: locked }),
      }));
    },
    undo() {
      setTimeline((h) => history.undo(h));
    },
    redo() {
      setTimeline((h) => history.redo(h));
    },
    savePreset(name: string, tags: readonly string[]) {
      const trimmed = name.trim().slice(0, 60);
      if (!trimmed) return;
      const createdAt = Date.now();
      const preset: UserPreset = {
        id: `${createdAt.toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`,
        name: trimmed,
        tags,
        favourite: false,
        createdAt,
        style: doc().style,
        recipe: doc().recipe,
      };
      // A failed write keeps its own notice rather than claiming success.
      if (storePresets([preset, ...presets()])) showNotice(`Saved "${trimmed}".`);
      setTimeline((h) => history.amend(h, { ...h.present, presetName: trimmed }));
    },
    loadUserPreset(id: string) {
      const preset = presets().find((p) => p.id === id);
      if (!preset) return;
      edit(() => ({ recipe: preset.recipe, style: preset.style, presetName: preset.name }));
    },
    loadFactoryPreset(index: number) {
      const preset = FACTORY_PRESETS[index];
      if (!preset) return;
      edit(() => ({ recipe: preset.recipe, style: preset.style, presetName: preset.name }));
    },
    toggleFavourite(id: string) {
      storePresets(presets().map((p) => (p.id === id ? { ...p, favourite: !p.favourite } : p)));
    },
    deletePreset(id: string) {
      const list = presets();
      const index = list.findIndex((p) => p.id === id);
      const preset = list[index];
      if (!preset) return;
      if (storePresets(list.filter((p) => p.id !== id))) {
        setDeleted({ preset, index, noticeId: showNotice(`Deleted "${preset.name}".`) });
      }
    },
    restoreDeleted() {
      const last = deleted();
      if (!last) return;
      const next = [...presets()];
      next.splice(last.index, 0, last.preset);
      if (storePresets(next)) setNotice(null);
      setDeleted(null);
    },
    importPresets(text: string): number {
      const incoming = parsePresets(text);
      const count = incoming.length;
      if (count === 0) showNotice('No presets found in that file.');
      else if (storePresets(mergePresets(presets(), incoming))) {
        showNotice(`Imported ${count} ${count === 1 ? 'preset' : 'presets'}.`);
      }
      return count;
    },
    exportPresets(): ExportFile {
      return {
        name: 'vagverk-presets.json',
        bytes: new TextEncoder().encode(serialisePresets(presets())),
        mime: 'application/json',
      };
    },
    exportNow() {
      const choice = exportChoice();
      if (choice === 'both') {
        download(exportBoth(recipe()));
        return;
      }
      const format = choice === 'custom' ? customFormat() : TARGETS[choice].format;
      download(exportSingle(recipe(), format));
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;

export const StudioContext = createContext<Studio>();
