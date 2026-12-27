import { createEffect, createMemo, createSignal } from 'solid-js';
import type { Player } from '../audio/player.ts';
import type { TableRequest } from '../audio/table-renderer.ts';
import { createTableRenderer } from '../audio/table-renderer.ts';
import type { TableData } from '../dsp/table.ts';
import { BAR_COUNT, SHAPE_POINTS } from '../dsp/table.ts';
import type { TableOptions } from '../export/table.ts';
import { DEFAULT_TABLE_OPTIONS, fitTableOptions, WAVE_SIZES } from '../export/table.ts';
import { midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import type { StyleId } from '../model/styles.ts';
import type { Table } from '../model/table.ts';
import { endSound } from '../model/table.ts';
import type { ScopeFrame } from '../viz/scope.ts';
import type { Speed } from './settings.ts';

export type Scan = 'off' | Speed;

const SCAN_RATES: Record<Scan, number> = { off: 0, slow: 0.15, fast: 1 };
const FRAME_POINTS = 512;

export function parseTableOptions(value: unknown): TableOptions {
  if (typeof value !== 'object' || value === null) return DEFAULT_TABLE_OPTIONS;
  const o = value as Partial<TableOptions>;
  const waveSize = WAVE_SIZES.find((size) => size === o.waveSize);
  if (waveSize === undefined || typeof o.stepped !== 'boolean') return DEFAULT_TABLE_OPTIONS;
  return fitTableOptions({ waveSize, stepped: o.stepped });
}

function tableFrame(data: TableData, index: number): ScopeFrame {
  const shape = data.shapes.subarray(index * SHAPE_POINTS, (index + 1) * SHAPE_POINTS);
  const wave = new Float64Array(FRAME_POINTS);
  for (let i = 0; i < FRAME_POINTS; i++) {
    const at = (i * SHAPE_POINTS) / FRAME_POINTS;
    const low = Math.floor(at);
    const part = at - low;
    wave[i] = shape[low]! * (1 - part) + shape[(low + 1) % SHAPE_POINTS]! * part;
  }
  const bars = data.bars.subarray(index * BAR_COUNT, (index + 1) * BAR_COUNT);
  return { wave, harmonics: Float64Array.from(bars) };
}

export interface MovementDeps {
  player: Player;
  recipe(): Recipe;
  style(): StyleId;
  table(): Table;
  moving(): boolean;
  // Whether the device for the current export choice glides between waves.
  smooth(options: TableOptions): boolean;
  // Whether that device plays each wave from its own start.
  alignEach(): boolean;
  speed: Speed;
  tableOptions: TableOptions;
}

export function createMovement(deps: MovementDeps) {
  const { player } = deps;
  const [data, setData] = createSignal<TableData | null>(null);
  const [position, setPositionValue] = createSignal(0);
  const [scan, setScanValue] = createSignal<Scan>(deps.speed);
  // The last Scan that was not off.
  const [speed, setSpeed] = createSignal<Speed>(deps.speed);
  const [tableOptions, setTableOptionsValue] = createSignal<TableOptions>(deps.tableOptions);
  // Kept beside the signal, so that late positions from the player are dropped at once.
  let currentScan: Scan = deps.speed;
  let currentSpeed = deps.speed;
  let wanted = false;
  let pending = false;
  let ready: (() => void) | null = null;

  const renderer = createTableRenderer((next, request) => {
    if (!wanted) return;
    setData(next);
    player.setTable(next, midiToHz(request.recipe.midi));
    pending = false;
    const call = ready;
    ready = null;
    call?.();
  });

  player.setScan(SCAN_RATES[currentScan]);
  player.onPosition((p) => {
    if (currentScan !== 'off') setPositionValue(p);
  });

  // A memo, so that only a change of answer renders again.
  const alignEach = createMemo(() => deps.alignEach());

  // Moving through the waves is not read here, so it renders nothing.
  const request = createMemo<TableRequest | null>(() => {
    if (!deps.moving()) return null;
    const recipe = deps.recipe();
    const table = deps.table();
    return { recipe, end: endSound(recipe, deps.style(), table), table, alignEach: alignEach() };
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
      player.setTable(null, 0);
    },
  );

  createEffect(
    () => deps.smooth(tableOptions()),
    (on) => player.setSmooth(on),
  );

  const tableData = createMemo(() => (request() ? data() : null));
  const nearest = createMemo(() => {
    const current = tableData();
    return current ? Math.round(position() * (current.count - 1)) : 0;
  });
  const frame = createMemo(() => {
    const current = tableData();
    // The index can lag behind a shorter table by one update.
    return current ? tableFrame(current, Math.min(nearest(), current.count - 1)) : null;
  });
  const terrain = createMemo(() => {
    const current = tableData();
    return current ? { count: current.count, shapes: current.shapes } : null;
  });

  // True while Scan is off only because choosing End turned it off.
  let heldForEnd = false;

  function setScan(next: Scan) {
    heldForEnd = false;
    currentScan = next;
    setScanValue(next);
    if (next !== 'off') {
      currentSpeed = next;
      setSpeed(next);
    }
    player.setScan(SCAN_RATES[next]);
  }

  function setPosition(p: number) {
    const next = Math.min(1, Math.max(0, p));
    setScan('off');
    setPositionValue(next);
    player.setPosition(next);
  }

  return {
    /** Calls back when the player holds the latest table; null forgets a waiting call. */
    whenReady(call: (() => void) | null) {
      ready = pending ? call : null;
      if (!pending) call?.();
    },
    tableData,
    frame,
    terrain,
    position,
    setPosition,
    /** Holds the wave of the end sound. */
    holdEnd(p: number) {
      const wasScanning = currentScan !== 'off' || heldForEnd;
      setPosition(p);
      heldForEnd = wasScanning;
    },
    /** Undoes what holdEnd did to Scan, unless Scan or Position were set since. */
    releaseEnd() {
      if (heldForEnd) setScan(currentSpeed);
    },
    /** Shows the start sound, leaving Scan on if it is on. */
    showStart() {
      const scanning = currentScan !== 'off';
      setPosition(0);
      if (scanning) setScan(currentSpeed);
    },
    scan,
    setScan,
    speed,
    /** Turns a Scan that is off back on. */
    resume() {
      if (currentScan === 'off') setScan(currentSpeed);
    },
    tableOptions,
    setTableOptions(patch: Partial<TableOptions>) {
      setTableOptionsValue((old) => fitTableOptions({ ...old, ...patch }));
    },
  };
}
