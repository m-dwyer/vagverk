import { createContext, createEffect, createMemo, createSignal, flush } from 'solid-js';
import type { FxSettings } from '../audio/fx.ts';
import { createPlayer } from '../audio/player.ts';
import { synthesise } from '../dsp/fft.ts';
import type { Tone } from '../dsp/render.ts';
import { alignedPhase, renderLoop, renderTone } from '../dsp/render.ts';
import { peakNormalise } from '../dsp/sources.ts';
import { fileStem } from '../export/naming.ts';
import { OCTAVE_SETUP, octaveStem, octaveSummary } from '../export/octaves.ts';
import type { ExportFile, PackFormat, PackItem } from '../export/pack.ts';
import type { ExportJob } from '../export/run.ts';
import { shotStem } from '../export/shot.ts';
import { stackStem, stackSummary } from '../export/stack.ts';
import type { TableOptions, TableTarget } from '../export/table.ts';
import { tableStem, tableSummary } from '../export/table.ts';
import type { ExportFormat } from '../export/targets.ts';
import {
  DEFAULT_CUSTOM,
  formatSummary,
  loopSetup,
  TARGETS,
  tableSetup,
} from '../export/targets.ts';
import { FX_FITS, fitForFx } from '../model/fx-fit.ts';
import type { RandomAmount } from '../model/randomise.ts';
import { randomise } from '../model/randomise.ts';
import type { Layer, LockId, MacroId, ParamId, Recipe, SourceKind } from '../model/recipe.ts';
import {
  MAX_LAYERS,
  MIDI_MAX,
  MIDI_MIN,
  makeLayer,
  makeRecipe,
  NO_PINS,
  PARAM_SPECS,
  parseLocks,
  parseRecipe,
} from '../model/recipe.ts';
import type { Shot, ShotKind } from '../model/shot.ts';
import { FACTORY_SHOTS, makeShot, parseShot, randomShot, SHOT_DEFAULTS } from '../model/shot.ts';
import type { Stack } from '../model/stack.ts';
import { isStacked, makeStack, NO_STACK, parseStack } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES, styleStart } from '../model/styles.ts';
import type { Sound, Table } from '../model/table.ts';
import { endSound, isMoving, NO_TABLE, parseTable } from '../model/table.ts';
import type { Look } from '../ui/look.ts';
import { applyLook, LOOK_KEY, parseLook } from '../ui/look.ts';
import { createExporting } from './exporting.ts';
import * as history from './history.ts';
import { createHits, hitName, shotOfKind } from './hits.ts';
import type { Kind, LastUsed } from './kind.ts';
import { keepStacked, kindOf, remember, withKind } from './kind.ts';
import { createMovement, parseTableOptions } from './movement.ts';
import { bakedRecipe, cycleCount, firstCycle, startedOwn } from './own.ts';
import type { KeyValueStore, UserPreset } from './presets.ts';
import {
  defaultPresetName,
  loadPresets,
  mergePresets,
  parsePresets,
  SESSION_KEY,
  savePresets,
  serialisePresets,
} from './presets.ts';
import type { Speed } from './settings.ts';
import { parseListening, parseSpeed } from './settings.ts';
import { decodeShare, shareUrl } from './share.ts';
import type { Side } from './sides.ts';
import {
  activeRecipe,
  adopt,
  automaticEnd,
  copyStartToEnd,
  sameShot,
  swapEnds,
  writeActive,
  writeMidi,
  writeShot,
  writeStack,
  writeTable,
} from './sides.ts';
import { createStacking } from './stacking.ts';
import { variationPack } from './variation-pack.ts';
import { createVariations } from './variations.ts';

export interface Doc {
  readonly recipe: Recipe;
  readonly style: StyleId;
  readonly presetName: string | null;
  readonly locks: readonly LockId[];
  readonly table: Table;
  readonly stack: Stack;
  readonly shot: Shot;
}

export type ExportChoice = 'digitakt2' | 'tonverk' | 'both' | 'custom';
export type Mode = 'instant' | 'deep' | 'hits';

interface Session {
  doc: Doc;
  mode: Mode;
  exportChoice: ExportChoice;
  customFormat: ExportFormat;
  volume: number;
  scan: Speed;
  tableOptions: TableOptions;
  octaveSet: boolean;
  fx: FxSettings;
  autoPlay: boolean;
  played: boolean;
}

const DEFAULT_FX: FxSettings = {
  on: false,
  cutoff: 0.7,
  reso: 0.2,
  effect: 'none',
  amount: 0.5,
};
const FX_EFFECTS: readonly FxSettings['effect'][] = [
  'none',
  'drive',
  'folder',
  'crush',
  'comb',
  'bank',
  'phaser',
  'chorus',
  'delay',
  'reverb',
];
const EXPORT_FAILED = "Couldn't make that file. Try again.";
const EXPORT_CHOICES: readonly ExportChoice[] = ['digitakt2', 'tonverk', 'both', 'custom'];
const SAVE_FAILED = "Couldn't save in this browser. Export your presets to keep them.";
const BAD_LINK = "That link doesn't hold a sound.";
const COPY_FAILED = "Couldn't copy. The link is in the address bar.";
const TOO_BIG_FOR_LINK = 'This sound is too big for a link. Save it as a preset instead.';
const NOTICE_MS = 5000;
const AUTO_NOTE_MS = 700;
// For a sound that moves or is a loop.
const AUTO_LONG_MS = 1600;
// The exports from the main button, which are confirmed beside it instead of by a notice.
const MAIN_EXPORTS: readonly ExportJob['kind'][] = ['sound', 'octaves', 'shot'];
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

function parseFx(value: unknown): FxSettings {
  if (typeof value !== 'object' || value === null) return DEFAULT_FX;
  const f = value as Partial<FxSettings>;
  const unit = (n: unknown, fallback: number) =>
    typeof n === 'number' && n >= 0 && n <= 1 ? n : fallback;
  return {
    on: f.on === true,
    cutoff: unit(f.cutoff, DEFAULT_FX.cutoff),
    reso: unit(f.reso, DEFAULT_FX.reso),
    effect: FX_EFFECTS.find((effect) => effect === f.effect) ?? DEFAULT_FX.effect,
    amount: unit(f.amount, DEFAULT_FX.amount),
  };
}

function restoreSession(storage: KeyValueStore): Session {
  let saved: {
    doc?: {
      recipe?: unknown;
      style?: unknown;
      presetName?: unknown;
      locks?: unknown;
      table?: unknown;
      stack?: unknown;
      shot?: unknown;
    };
    octaveSet?: unknown;
    fx?: unknown;
    scan?: unknown;
    tableOptions?: unknown;
    mode?: unknown;
    exportChoice?: unknown;
    customFormat?: unknown;
    volume?: unknown;
    autoPlay?: unknown;
    played?: unknown;
  } = {};
  try {
    saved = JSON.parse(storage.getItem(SESSION_KEY) ?? '{}') ?? {};
  } catch {
    // unreadable or corrupt session: start fresh
  }
  const recipe = parseRecipe(saved.doc?.recipe);
  const style = STYLE_IDS.find((id) => id === saved.doc?.style) ?? 'acid';
  const name = saved.doc?.presetName;
  const locks = parseLocks(saved.doc?.locks);
  const shot = parseShot(saved.doc?.shot) ?? makeShot({ ...SHOT_DEFAULTS.kick, kind: 'kick' });
  return {
    doc: recipe
      ? {
          recipe,
          style,
          presetName: typeof name === 'string' ? name : null,
          locks,
          table: parseTable(saved.doc?.table),
          stack: parseStack(saved.doc?.stack),
          shot,
        }
      : {
          recipe: styleStart('acid', 36),
          style: 'acid',
          presetName: null,
          locks,
          table: NO_TABLE,
          stack: NO_STACK,
          shot,
        },
    octaveSet: saved.octaveSet === true,
    fx: parseFx(saved.fx),
    scan: parseSpeed(saved.scan),
    tableOptions: parseTableOptions(saved.tableOptions),
    mode: saved.mode === 'deep' || saved.mode === 'hits' ? saved.mode : 'instant',
    exportChoice: EXPORT_CHOICES.find((c) => c === saved.exportChoice) ?? 'digitakt2',
    customFormat: parseFormat(saved.customFormat),
    volume:
      typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1
        ? saved.volume
        : 0.6,
    ...parseListening(saved),
  };
}

function bars({ spectrum, reference }: Tone, count: number): Float64Array {
  const out = new Float64Array(count);
  const full = reference > 0 ? reference : 1;
  for (let i = 0; i < count; i++) {
    out[i] = Math.min(1, Math.hypot(spectrum.re[i + 1]!, spectrum.im[i + 1]!) / full);
  }
  return out;
}

function readPresets(storage: KeyValueStore): UserPreset[] {
  try {
    return loadPresets(storage);
  } catch {
    return [];
  }
}

function readLook(storage: KeyValueStore): Look {
  try {
    return parseLook(storage.getItem(LOOK_KEY));
  } catch {
    return parseLook(null);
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
  const [mode, setModeValue] = createSignal<Mode>(session.mode);
  // Kept beside the signal, so that a note right after a mode change plays the right thing.
  let currentMode = session.mode;
  const [volume, setVolume] = createSignal(session.volume);
  const [notice, setNotice] = createSignal<{ id: number; text: string; error: boolean } | null>(
    null,
  );
  const [autoPlay, setAutoPlayValue] = createSignal(session.autoPlay);
  const [played, setPlayed] = createSignal(session.played);
  // The name of the file from the last main export, while it still matches the page.
  const [exported, setExported] = createSignal<string | null>(null);
  const [deleted, setDeleted] = createSignal<{
    preset: UserPreset;
    index: number;
    noticeId: number;
  } | null>(null);
  const [sounding, setSounding] = createSignal<number | null>(null);
  // Kept beside the signal, which still holds the old value right after a write.
  let currentLook = readLook(storage);
  const [look, setLookValue] = createSignal<Look>(currentLook);
  applyLook(currentLook);

  const doc = createMemo(() => timeline().present);
  const [octaveSet, setOctaveSet] = createSignal(session.octaveSet);
  const octaves = createMemo(() => exportChoice() === 'tonverk' && octaveSet());
  // Kept beside the signal, so that two changes in a row both apply.
  let currentFx = session.fx;
  const [fx, setFxValue] = createSignal<FxSettings>(currentFx);
  player.setFx(currentFx);

  // Kept beside the signal, so that an edit right after setSide reaches the right sound.
  let currentSide: Side = 'start';
  const [chosenSide, setChosenSide] = createSignal<Side>('start');
  // Undo can stop the movement without going through the handlers below.
  const side = createMemo<Side>(() => (isMoving(doc().table) ? chosenSide() : 'start'));
  const sideIn = (d: Doc): Side => (isMoving(d.table) ? currentSide : 'start');

  function chooseSide(next: Side) {
    currentSide = next;
    setChosenSide(next);
    if (next === 'start') movement.releaseEnd();
  }

  // Keyed by recipe object, so auditioning and returning never render a sound twice.
  const tones = new WeakMap<Recipe, Tone>();
  function toneOf(target: Recipe): Tone {
    let found = tones.get(target);
    if (!found) {
      found = renderTone(target);
      tones.set(target, found);
    }
    return found;
  }

  const variations = createVariations({
    start: () => ({
      recipe: activeRecipe(doc(), sideIn(doc())),
      style: doc().style,
      amount: randomAmount(),
      locks: doc().locks,
    }),
    toneOf,
    sounding,
    play,
    stop,
    use: (chosen) => edit((d) => ({ ...writeActive(d, sideIn(d), chosen), presetName: null })),
    exportPack: (picks, label) => {
      const { items, presets } = variationPack(doc(), sideIn(doc()), picks, Date.now());
      runPack(items, label, serialisePresets(presets));
    },
    exportChain: (recipes) =>
      startExport({
        kind: 'chain',
        recipes,
        target: exportChoice(),
        options: movement.tableOptions(),
        custom: customFormat(),
      }),
  });

  // The sound that is shown, played and exported; `doc` is what history holds.
  const current = createMemo(() => adopt(doc(), side(), variations.auditioned()));
  const recipe = createMemo(() => current().recipe);
  const style = createMemo(() => current().style);
  const table = createMemo(() => current().table);
  const moving = createMemo(() => isMoving(table()));
  const stack = createMemo(() => current().stack);
  const stacked = createMemo(() => isStacked(stack()));
  const kind = createMemo(() => kindOf(table(), stack()));
  // Noted when a kind is left, so that choosing it again brings its settings back.
  let lastUsed: LastUsed = {};
  const active = createMemo(() =>
    side() === 'end' ? endSound(recipe(), style(), table()) : recipe(),
  );

  const startKeys = new WeakMap<ExportJob, string>();
  const exporter = createExporting(
    () => showNotice(EXPORT_FAILED, { error: true }),
    (name, job) => {
      // A page that changed while the file was made gets the plain notice.
      if (MAIN_EXPORTS.includes(job.kind) && startKeys.get(job) === exportKey()) setExported(name);
      else showNotice(`Downloaded ${name}.`);
    },
  );
  function startExport(job: ExportJob) {
    if (MAIN_EXPORTS.includes(job.kind)) setExported(null);
    startKeys.set(job, exportKey());
    exporter.run(job);
  }
  const shot = createMemo(() => doc().shot);
  const hits = createHits({
    player,
    active: () => mode() === 'hits',
    shot,
    recipe,
    amount: randomAmount,
    exportChoice,
    customFormat,
    use: (chosen) => editShot((d) => writeShot(d, chosen)),
    run: startExport,
  });
  function runPack(items: readonly PackItem[], label: string, presetsJson: string) {
    startExport({
      kind: 'pack',
      items,
      format: packFormat(),
      label,
      presetsJson,
      options: movement.tableOptions(),
    });
  }

  const stacking = createStacking({
    player,
    recipe,
    style,
    table,
    stack,
    moving,
    stacked,
  });

  const movement = createMovement({
    player,
    recipe,
    style,
    table,
    moving,
    smooth: (options) => {
      const choice = exportChoice();
      if (choice === 'digitakt2') return false;
      return choice === 'both' || !options.stepped;
    },
    alignEach: () => exportChoice() === 'digitakt2',
    speed: session.scan,
    tableOptions: session.tableOptions,
  });

  const tone = createMemo(() => toneOf(active()));
  const loop = createMemo(() => renderLoop(active(), 48000, undefined, tone().spectrum));
  const scopeFrame = createMemo(() => {
    const fromTable = movement.frame();
    if (fromTable) return fromTable;
    const shown = tone();
    return {
      wave: peakNormalise(synthesise(shown.spectrum, 512)),
      harmonics: bars(shown, 48),
    };
  });
  const harmonicLevels = createMemo(() => bars(tone(), 32));
  const sound = createMemo<Sound>(() => ({
    recipe: recipe(),
    style: style(),
    table: table(),
    stack: stack(),
  }));
  // 'both' is named after its Digitakt II file.
  const stem = createMemo(() => {
    if (mode() === 'hits') return hits.stem();
    if (stacked()) return stackStem(sound());
    if (!moving()) return fileStem(recipe());
    const choice = exportChoice();
    const target = choice === 'both' ? 'digitakt2' : choice;
    return tableStem(sound(), target, movement.tableOptions());
  });
  const fileName = createMemo(() => {
    if (mode() === 'hits') return hits.fileName();
    if (octaves()) return `${octaveStem(sound())}.zip`;
    return exportChoice() === 'both' ? `vagverk_${stem()}.zip` : `${stem()}.wav`;
  });
  // Everything that the confirmation of an export depends on.
  const exportKey = createMemo(() =>
    JSON.stringify([
      fileName(),
      exportChoice(),
      customFormat(),
      movement.tableOptions(),
      octaveSet(),
    ]),
  );
  const exportSummaries = createMemo((): { label: string; text: string }[] => {
    if (mode() === 'hits') return hits.summaries();
    const choice = exportChoice();
    const targets: readonly TableTarget[] = choice === 'both' ? ['digitakt2', 'tonverk'] : [choice];
    return targets.map((target) => {
      const format = target === 'custom' ? customFormat() : TARGETS[target].format;
      // Device files of a loop are stereo.
      const loopFormat: ExportFormat = target === 'custom' ? format : { ...format, channels: 2 };
      if (octaves()) return { label: 'Tonverk', text: octaveSummary(sound()) };
      return {
        label: target === 'custom' ? 'Custom' : TARGETS[target].label,
        text: stacked()
          ? stackSummary(sound(), loopFormat)
          : moving()
            ? tableSummary(sound(), target, movement.tableOptions(), format)
            : formatSummary(format),
      };
    });
  });
  const exportLabel = createMemo(() => {
    if (exporter.exporting()) return 'Exporting…';
    if (mode() === 'hits') return 'Export hit';
    const choice = exportChoice();
    if (choice === 'both') return 'Export both as ZIP';
    if (octaves()) return 'Export octave set';
    if (stacked()) return 'Export loop';
    if (!moving()) return 'Export WAV';
    return choice === 'digitakt2' ? 'Export chain' : 'Export wavetable';
  });
  const canUndo = createMemo(() => history.canUndo(timeline()));
  const canRedo = createMemo(() => history.canRedo(timeline()));
  const canRestore = createMemo(() => {
    const current = notice();
    return current !== null && current.id === deleted()?.noticeId;
  });

  let noticeCount = 0;
  let saveFailureShown = false;

  function showNotice(text: string, { error = false }: { error?: boolean } = {}): number {
    const id = ++noticeCount;
    setNotice({ id, text, error });
    return id;
  }

  function reportSaveFailure() {
    if (saveFailureShown) return;
    saveFailureShown = true;
    showNotice(SAVE_FAILED, { error: true });
  }

  function storePresets(next: UserPreset[]): boolean {
    setPresets(next);
    const stored = savePresets(storage, next);
    if (!stored) showNotice(SAVE_FAILED, { error: true });
    return stored;
  }

  // An edit starts from the sound on show, so the first one adopts an auditioned variation as part
  // of its own step. One that changes nothing leaves the audition alone.
  function write(
    step: (h: history.History<Doc>, next: Doc) => history.History<Doc>,
    change: (from: Doc) => Doc,
  ) {
    const chosen = variations.pending();
    let idle = false;
    setTimeline((h) => {
      const from = adopt(h.present, sideIn(h.present), chosen);
      const next = change(from);
      idle = chosen !== null && next === from;
      return idle ? h : step(h, next);
    });
    if (!idle) variations.audition(null);
  }

  function edit(change: (present: Doc) => Doc) {
    write(history.commit, change);
  }

  function previewDoc(change: (present: Doc) => Doc) {
    write(history.preview, change);
  }

  // While auditioning, undo and redo only end the audition.
  function travel(move: (h: history.History<Doc>) => history.History<Doc>) {
    if (variations.pending()) variations.audition(null);
    else setTimeline(move);
  }

  function tweak(current: Recipe, patch: Partial<Recipe>): Recipe {
    const next = { ...current, ...patch };
    return makeRecipe({ ...next, layers: [...next.layers], pins: [...next.pins] });
  }

  function onActive(d: Doc, make: (current: Recipe) => Recipe): Doc {
    const at = sideIn(d);
    const current = activeRecipe(d, at);
    const next = make(current);
    return next === current ? d : writeActive(d, at, next);
  }

  function preview(make: (current: Recipe) => Recipe) {
    previewDoc((d) => onActive(d, make));
  }

  function change(make: (current: Recipe) => Recipe) {
    edit((d) => onActive(d, make));
  }

  // Movement that starts or stops leaves the controls on the start sound.
  function followMotion(motion: number | undefined) {
    if (!moving() || (motion !== undefined && !(motion > 0))) chooseSide('start');
  }

  function withLayer(current: Recipe, index: number, patch: Partial<Layer>): Recipe {
    const layers = current.layers.map((layer, i) =>
      i === index ? makeLayer({ ...layer, ...patch }) : layer,
    );
    return tweak(current, { layers });
  }

  function withPin(current: Recipe, harmonic: number, value: number | null): Recipe {
    const pins = current.pins.map((pin, i) => (i === harmonic - 1 ? value : pin));
    return tweak(current, { pins });
  }

  // The loop view is shown in the same edit that first turns the stack on.
  function followStack(patch: Partial<Stack>) {
    if (!stacked() && isStacked(makeStack({ ...stack(), ...patch }))) stacking.setView('loop');
  }

  function previewStack(patch: Partial<Stack>) {
    followStack(patch);
    previewDoc((d) => writeStack(d, patch));
  }

  function packFormat(): PackFormat {
    const choice = exportChoice();
    if (choice === 'custom') return { kind: 'custom', format: customFormat() };
    return {
      kind: 'devices',
      targets: choice === 'both' ? ['digitakt2', 'tonverk'] : [choice],
    };
  }

  // A note from Auto-play is kept out of `sounding`, so Play still reads Play and every other
  // note simply takes it over.
  let autoNote = false;
  let autoTimer: ReturnType<typeof setTimeout> | undefined;

  /** Forgets the Auto-play note without silencing it, for a note that takes over. */
  function forgetAutoNote() {
    movement.whenReady(null);
    stacking.whenReady(null);
    clearTimeout(autoTimer);
    autoNote = false;
  }

  function endAutoNote() {
    const on = autoNote;
    forgetAutoNote();
    if (on) player.noteOff();
  }

  function startAutoNote() {
    endAutoNote();
    // The player must hold the new sound before the note starts.
    flush();
    if (!autoPlay() || sounding() !== null || !player.supported) return;
    player.wake();
    const start = () => {
      if (document.hidden) return;
      autoNote = true;
      player.noteOn(current().recipe.midi);
      autoTimer = setTimeout(endAutoNote, stacked() || moving() ? AUTO_LONG_MS : AUTO_NOTE_MS);
    };
    if (stacked()) stacking.whenReady(start);
    else if (moving()) movement.whenReady(start);
    else start();
  }

  function play(midi: number) {
    forgetAutoNote();
    if (currentMode === 'hits') hits.play(midi);
    else player.noteOn(midi);
    setSounding(midi);
  }

  // A hit plays itself out; letting go of the key only puts its light out.
  function stop() {
    endAutoNote();
    if (currentMode !== 'hits') player.noteOff();
    setSounding(null);
  }

  function changeMode(next: Mode) {
    if (next === currentMode) return;
    endAutoNote();
    if (next === 'hits') {
      variations.audition(null);
      stop();
    } else if (currentMode === 'hits') {
      hits.stop();
      setSounding(null);
    }
    currentMode = next;
    setModeValue(next);
  }

  // Every edit to the hit is heard once, unless Auto-play is off.
  function editShot(change: (present: Doc) => Doc) {
    let changed = false;
    edit((d) => {
      const next = change(d);
      changed = next !== d;
      return next;
    });
    flush();
    if (changed && autoPlay()) hits.play();
  }

  createEffect(
    () => exportKey(),
    () => {
      setExported(null);
    },
  );

  createEffect(
    () => ({ loop: loop(), midi: active().midi }),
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
        mode: mode(),
        exportChoice: exportChoice(),
        customFormat: customFormat(),
        volume: volume(),
        scan: movement.speed(),
        tableOptions: movement.tableOptions(),
        octaveSet: octaveSet(),
        fx: fx(),
        autoPlay: autoPlay(),
        played: played(),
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
      if (!current || current.error) return;
      let timer: ReturnType<typeof setTimeout>;
      const expire = () => {
        // Asked of the page, as a notice that goes away sends no leave or blur.
        if (document.querySelector('.notice-body:hover, .notice-body:focus-within')) {
          timer = setTimeout(expire, NOTICE_MS);
        } else setNotice((n) => (n?.id === current.id ? null : n));
      };
      timer = setTimeout(expire, NOTICE_MS);
      return () => clearTimeout(timer);
    },
  );

  function playShot() {
    flush();
    hits.play();
  }

  return {
    doc,
    current,
    loop,
    scopeFrame,
    canUndo,
    canRedo,
    canRestore,
    presets,
    exportChoice,
    customFormat,
    stem,
    suggestedName(): string {
      return mode() === 'hits' ? hitName(stem()) : defaultPresetName(current().recipe);
    },
    randomAmount,
    mode,
    setMode: changeMode,
    shot,
    previewShot(patch: Partial<Shot>) {
      previewDoc((d) => writeShot(d, patch));
    },
    setShot(patch: Partial<Shot>) {
      editShot((d) => writeShot(d, patch));
    },
    setShotKind(kind: ShotKind) {
      editShot((d) => writeShot(d, shotOfKind(d.shot, kind)));
    },
    randomiseShot() {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const amount = randomAmount();
      editShot((d) => writeShot(d, randomShot(d.shot, seed, amount)));
    },
    playShot,
    shotPeaks: hits.peaks,
    shotSeconds: hits.seconds,
    loadFactoryShot(index: number) {
      const preset = FACTORY_SHOTS[index];
      if (!preset) return;
      edit((d) => writeShot(d, preset.shot));
      if (autoPlay()) playShot();
    },
    kit: hits.kit,
    setOwn(cycles: string) {
      change((r) =>
        r.source === 'own' && r.own === cycles ? r : tweak(r, { source: 'own', own: cycles }),
      );
    },
    previewOwn(cycles: string) {
      preview((r) => tweak(r, { source: 'own', own: cycles }));
    },
    startOwn() {
      change(startedOwn);
    },
    bakeSound() {
      change((r) => bakedRecipe(r, toneOf(r)));
    },
    ownPoints: () => firstCycle(active()),
    ownCount: () => cycleCount(active()),
    heard: active,
    harmonicLevels,
    variations,
    volume,
    notice,
    dismissNotice() {
      setNotice(null);
    },
    exported,
    autoPlay,
    setAutoPlay(on: boolean) {
      setAutoPlayValue(on);
      if (!on) endAutoNote();
    },
    endAutoNote,
    played,
    /** Play and Space. */
    togglePlay() {
      setPlayed(true);
      if (currentMode === 'hits') playShot();
      else if (sounding() === null) play(current().recipe.midi);
      else stop();
    },
    /** A key of the keyboard, on the page or the computer. */
    strike(midi: number) {
      setPlayed(true);
      play(midi);
    },
    sounding,
    supported: player.supported,
    phase: () => player.phase(),
    setExportChoice,
    setCustomFormat,
    setRandomAmount,
    setVolume,
    play,
    stop,
    look,
    setLook(patch: Partial<Look>) {
      currentLook = { ...currentLook, ...patch };
      applyLook(currentLook);
      setLookValue(currentLook);
      try {
        storage.setItem(LOOK_KEY, JSON.stringify(currentLook));
      } catch {
        reportSaveFailure();
      }
    },

    active,
    side,
    setSide(next: Side) {
      if (next === 'end' && !moving()) return;
      chooseSide(next);
      if (next === 'start') movement.showStart();
      else movement.holdEnd(table().path === 'return' ? 0.5 : 1);
    },
    moving,
    kind,
    setKind(next: Kind) {
      if (next === 'loop' && !stacked()) stacking.setView('loop');
      edit((d) => {
        const made = withKind(d, next, lastUsed);
        if (made !== d) lastUsed = remember(d, lastUsed);
        return made;
      });
      // After the write, so that an audition of the end sound is adopted as the end sound.
      followMotion(next === 'single' ? 0 : undefined);
      if (next === 'wavetable') movement.resume();
    },
    startNew() {
      endAutoNote();
      chooseSide('start');
      variations.audition(null);
      edit((d) => ({
        ...d,
        recipe: makeRecipe({ source: 'saw', midi: d.recipe.midi }),
        presetName: null,
        locks: [],
        table: NO_TABLE,
        stack: NO_STACK,
      }));
    },
    previewMotion(value: number) {
      previewDoc((d) => writeTable(d, { motion: value }));
      // After the write, so that an audition of the end sound is adopted as the end sound.
      followMotion(value);
      // The end sound stays held while it is edited.
      if (currentSide === 'start') movement.resume();
    },
    previewCurve(value: number) {
      previewDoc((d) => writeTable(d, { curve: value }));
    },
    setTable(patch: Partial<Table>) {
      edit((d) => writeTable(d, patch));
      followMotion(patch.motion);
    },
    swapEnds() {
      edit(swapEnds);
    },
    copyStartToEnd() {
      followMotion(undefined);
      edit(copyStartToEnd);
    },
    automaticEnd() {
      edit(automaticEnd);
    },
    position: movement.position,
    setPosition: movement.setPosition,
    scan: movement.scan,
    setScan: movement.setScan,
    views: stacking.views,
    view: stacking.view,
    setView: stacking.setView,
    stacked,
    previewThick(value: number) {
      previewStack({ thick: value });
    },
    previewStack,
    setStack(patch: Partial<Stack>) {
      followStack(patch);
      edit((d) => writeStack(d, keepStacked(d.stack, patch)));
    },
    applyFxFit(id: (typeof FX_FITS)[number]['id']) {
      const fit = FX_FITS.find((f) => f.id === id);
      if (!fit) return;
      change((r) => fitForFx(r, id));
      showNotice(fit.hint);
    },
    loopPeaks: stacking.loopPeaks,
    loopPhase: () => player.loopPhase(),
    octaveSet,
    setOctaveSet,
    fx,
    setFx(patch: Partial<FxSettings>) {
      currentFx = { ...currentFx, ...patch };
      setFxValue(currentFx);
      player.setFx(currentFx);
    },
    exporting: exporter.exporting,
    exportLabel,
    terrain: movement.terrain,
    tableData: movement.tableData,
    tableOptions: movement.tableOptions,
    setTableOptions: movement.setTableOptions,
    exportSummaries,
    setupFor(target: 'digitakt2' | 'tonverk'): readonly string[] {
      if (mode() === 'hits') return hits.setup(target);
      if (target === 'tonverk' && octaves()) return OCTAVE_SETUP;
      if (stacked()) return loopSetup(target);
      return moving() ? tableSetup(target, table().waves) : TARGETS[target].setup;
    },
    fileName,
    setStyle(id: StyleId) {
      chooseSide('start');
      edit((d) => ({
        ...d,
        recipe: styleStart(id, d.recipe.midi),
        style: id,
        presetName: null,
        table: d.table.end === null ? d.table : { ...d.table, end: null },
      }));
      startAutoNote();
    },
    setSource(source: SourceKind) {
      change((r) => (r.source === source ? r : tweak(r, { source })));
    },
    previewMacro(id: MacroId, value: number) {
      preview((r) => tweak(r, { macros: { ...r.macros, [id]: value } }));
    },
    previewParam(id: ParamId, value: number) {
      preview((r) => tweak(r, { params: { ...r.params, [id]: value } }));
    },
    resetParam(id: ParamId) {
      const value = PARAM_SPECS[id].default;
      change((r) =>
        r.params[id] === value ? r : tweak(r, { params: { ...r.params, [id]: value } }),
      );
    },
    isLocked(id: LockId): boolean {
      return doc().locks.includes(id);
    },
    toggleLock(id: LockId) {
      edit((d) => ({
        ...d,
        locks: parseLocks(
          d.locks.includes(id) ? d.locks.filter((lock) => lock !== id) : [...d.locks, id],
        ),
      }));
    },
    clearLocks() {
      edit((d) => (d.locks.length === 0 ? d : { ...d, locks: [] }));
    },
    addLayer() {
      edit((d) =>
        onActive(d, (r) => {
          const { layers, source: base } = r;
          if (layers.length >= MAX_LAYERS) return r;
          const source = STYLES[d.style].sources.find((kind) => kind !== base) ?? 'sine';
          const added = makeLayer({ source, level: 0.5 });
          const aligned = { ...added, phase: alignedPhase(r, added) };
          return tweak(r, { layers: [...layers, aligned] });
        }),
      );
    },
    removeLayer(index: number) {
      change((r) => tweak(r, { layers: r.layers.filter((_, i) => i !== index) }));
    },
    setLayer(index: number, patch: Partial<Layer>) {
      change((r) => withLayer(r, index, patch));
    },
    previewLayer(index: number, patch: Partial<Layer>) {
      preview((r) => withLayer(r, index, patch));
    },
    previewPin(harmonic: number, value: number) {
      preview((r) => withPin(r, harmonic, value));
    },
    clearPin(harmonic: number) {
      change((r) => (r.pins[harmonic - 1] === null ? r : withPin(r, harmonic, null)));
    },
    clearPins() {
      change((r) => (r.pins.every((pin) => pin === null) ? r : tweak(r, { pins: NO_PINS })));
    },
    endGesture() {
      let changed = false;
      setTimeline((h) => {
        const base = h.gestureBase;
        changed = base !== null && !sameShot(base.shot, h.present.shot);
        return history.endGesture(h);
      });
      if (currentMode !== 'hits') return;
      flush();
      if (changed && autoPlay()) hits.play();
    },
    setMidi(value: number) {
      const midi = Math.min(MIDI_MAX, Math.max(MIDI_MIN, Math.round(value)));
      const note = sounding();
      if (note !== null) play(midi + (note - active().midi));
      edit((d) => writeMidi(d, midi));
    },
    randomiseNow() {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const amount = randomAmount();
      edit((d) =>
        onActive(d, (r) => randomise(r, { amount, style: d.style, seed, locks: new Set(d.locks) })),
      );
      startAutoNote();
    },
    undo() {
      endAutoNote();
      travel(history.undo);
    },
    redo() {
      endAutoNote();
      travel(history.redo);
    },
    savePreset(name: string, tags: readonly string[]) {
      const trimmed = name.trim().slice(0, 60);
      if (!trimmed) return;
      const createdAt = Date.now();
      const chosen = variations.pending();
      const saved = adopt(doc(), sideIn(doc()), chosen);
      const preset: UserPreset = {
        id: `${createdAt.toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`,
        name: trimmed,
        tags,
        favourite: false,
        createdAt,
        style: saved.style,
        recipe: saved.recipe,
        locks: saved.locks,
        table: saved.table,
        stack: saved.stack,
        shot: currentMode === 'hits' ? saved.shot : null,
      };
      // A failed write keeps its own notice rather than claiming success.
      if (storePresets([preset, ...presets()])) showNotice(`Saved "${trimmed}".`);
      setTimeline((h) => {
        const next = { ...adopt(h.present, sideIn(h.present), chosen), presetName: trimmed };
        // Adopting a variation is a change to the sound, so it gets its own undo step.
        return chosen ? history.commit(h, next) : history.amend(h, next);
      });
      variations.audition(null);
    },
    loadUserPreset(id: string) {
      const preset = presets().find((p) => p.id === id);
      if (!preset) return;
      variations.audition(null);
      const { recipe: loaded, style, name, locks, table: saved, stack: savedStack, shot } = preset;
      if (shot) {
        changeMode('hits');
        edit((d) => ({
          ...d,
          recipe: shot.body === 'sound' ? loaded : d.recipe,
          shot,
          presetName: name,
        }));
        if (autoPlay()) playShot();
        return;
      }
      if (currentMode === 'hits') changeMode('instant');
      chooseSide('start');
      edit((d) => ({
        recipe: loaded,
        style,
        presetName: name,
        locks,
        table: saved,
        stack: savedStack,
        shot: d.shot,
      }));
      if (kindOf(saved, savedStack) === 'wavetable') movement.resume();
      startAutoNote();
    },
    /** Opens the sound in the address, if there is one, as one step and without playing it. */
    openLink() {
      const { hash, pathname, search } = window.location;
      if (!hash.startsWith('#s=')) return;
      window.history.replaceState(window.history.state, '', pathname + search);
      endAutoNote();
      const link = decodeShare(hash.slice(3));
      if (!link) {
        showNotice(BAD_LINK, { error: true });
        return;
      }
      variations.audition(null);
      const { shot, name } = link;
      if (shot) {
        changeMode('hits');
        edit((d) => ({
          ...d,
          recipe: shot.body === 'sound' ? link.recipe : d.recipe,
          shot,
          presetName: name ?? null,
        }));
      } else {
        if (currentMode === 'hits') changeMode('instant');
        chooseSide('start');
        edit((d) => ({
          ...d,
          recipe: link.recipe,
          style: link.style,
          presetName: name ?? null,
          table: link.table,
          stack: link.stack,
        }));
        if (kindOf(link.table, link.stack) === 'wavetable') movement.resume();
      }
      const fallback = shot ? hitName(shotStem(shot, link.recipe)) : defaultPresetName(link.recipe);
      showNotice(`Opened "${name ?? fallback}".`);
    },
    copyLink() {
      const { presetName, style, recipe, table, stack, shot } = current();
      const url = shareUrl(
        {
          ...(presetName ? { name: presetName } : {}),
          style,
          recipe,
          table,
          stack,
          ...(currentMode === 'hits' ? { shot } : {}),
        },
        window.location.href,
      );
      if (url === null) {
        showNotice(TOO_BIG_FOR_LINK, { error: true });
        return;
      }
      const failed = () => {
        window.history.replaceState(window.history.state, '', url);
        showNotice(COPY_FAILED, { error: true });
      };
      if (!navigator.clipboard?.writeText) {
        failed();
        return;
      }
      navigator.clipboard.writeText(url).then(() => showNotice('Link copied.'), failed);
    },
    loadFactoryPreset(index: number) {
      const preset = FACTORY_PRESETS[index];
      if (!preset) return;
      variations.audition(null);
      if (currentMode === 'hits') changeMode('instant');
      chooseSide('start');
      edit((d) => ({
        ...d,
        recipe: preset.recipe,
        style: preset.style,
        presetName: preset.name,
        table: preset.table,
        stack: preset.stack,
      }));
      if (kindOf(preset.table, preset.stack) === 'wavetable') movement.resume();
      startAutoNote();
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
      if (count === 0) showNotice('No presets found in that file.', { error: true });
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
    exportPresetPack() {
      const list = presets();
      if (list.length === 0) return;
      const items = list.map((p) => ({
        recipe: p.recipe,
        name: p.name,
        sound: { recipe: p.recipe, style: p.style, table: p.table, stack: p.stack },
        ...(p.shot ? { shot: p.shot } : {}),
      }));
      runPack(items, 'presets', serialisePresets(list));
    },
    exportNow() {
      if (mode() === 'hits') {
        hits.exportNow();
        return;
      }
      if (octaves()) {
        startExport({ kind: 'octaves', sound: sound() });
        return;
      }
      startExport({
        kind: 'sound',
        sound: sound(),
        target: exportChoice(),
        options: movement.tableOptions(),
        custom: customFormat(),
      });
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;

export const StudioContext = createContext<Studio>();
