import type { Ticker } from 'pixi.js';
import { Application, Container, Graphics } from 'pixi.js';
import { sweepPlace } from '../dsp/stack.ts';
import { createLoop } from './loop.ts';
import type { TerrainTable } from './terrain.ts';
import { createTerrain } from './terrain.ts';

export interface ScopeFrame {
  wave: Float64Array; // 512 points of one cycle, peak 1
  harmonics: Float64Array; // 48 magnitudes 0..1
}

export interface ScopeColours {
  trace: string;
  bars: string;
  playhead: string;
  grid: string;
  screen: string;
  pin: string;
}

export interface Scope {
  update(frame: ScopeFrame): void;
  setTable(t: TerrainTable | null): void;
  setPosition(p: number): void;
  setPeaks(peaks: Float32Array | null): void;
  // sweeps is 0 when the sound is not a moving loop; returns is true for a There and back table.
  setSweeps(sweeps: number, returns: boolean): void;
  setView(v: 'wave' | 'table' | 'loop'): void;
  setColours(c: ScopeColours): void;
  destroy(): void;
}

const SIDE = 24;
const GAP = 2;
const GHOST_MS = 600;
// Frames closer together than this are one continuous movement, which gets no ghost.
const GHOST_GAP_MS = 100;
const DOT_CYCLES_PER_SECOND = 0.5;
const SETTLED = 1e-4;
// Least time between renders when only a playhead or the table position has moved.
const PLAYHEAD_FRAME_MS = 33;

// Returns true while any point is still short of its target.
function ease(shown: Float64Array, target: Float64Array, amount: number): boolean {
  let moving = false;
  for (let i = 0; i < shown.length; i++) {
    const diff = target[i]! - shown[i]!;
    if (Math.abs(diff) < SETTLED) {
      shown[i] = target[i]!;
    } else {
      shown[i] = shown[i]! + diff * amount;
      moving = true;
    }
  }
  return moving;
}

export async function createScope(
  host: HTMLElement,
  getPhase: () => number,
  getLoopPhase: () => number,
  reducedMotion: boolean,
  initialColours: ScopeColours,
): Promise<Scope> {
  const app = new Application();
  await app.init({
    resizeTo: host,
    antialias: true,
    backgroundAlpha: 0,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio, 2),
  });
  // Rendered by hand below, so that idle frames cost nothing.
  app.ticker.remove(app.render, app);
  app.ticker.maxFPS = 60;
  host.appendChild(app.canvas);
  const observer = new ResizeObserver(() => app.queueResize());
  observer.observe(host);

  const grid = new Graphics();
  const bars = new Graphics();
  const ghost = new Graphics();
  const trace = new Graphics();
  const playhead = new Graphics();
  const terrain = createTerrain(initialColours);
  const loop = createLoop(initialColours);
  // Cached as a texture while settled, so that a moving playhead does not redraw the wave.
  const still = new Container();
  still.addChild(bars, ghost, trace);
  const root = new Container();
  root.addChild(grid, still, playhead, terrain.container, loop.container);
  app.stage.addChild(root);

  let targetWave = new Float64Array(0);
  let targetBars = new Float64Array(0);
  let shownWave = new Float64Array(0);
  let shownBars = new Float64Array(0);
  let ghostWave: Float64Array | null = null;
  let ghostAge = 0;
  let dot = 0;
  let drawnSounding = false;
  let drawnLoopPhase = 0;
  let positionMoved = false;
  let position = 0;
  let tableCount = 0;
  let sweeps = 0;
  let returns = false;
  // The table row that follows the loop, or -1 while the highlight follows the position.
  let drawnRow = -1;
  let sinceRender = 0;
  let waveStale = true;
  let dirty = true;
  let gridDirty = true;
  let colours = initialColours;
  let width = 0;
  let height = 0;
  let destroyed = false;
  let view: 'wave' | 'table' | 'loop' = 'wave';
  let lastUpdate = Number.NEGATIVE_INFINITY;

  function strokeWave(
    g: Graphics,
    wave: Float64Array,
    style: { width: number; color: string; alpha: number },
  ): void {
    const n = wave.length;
    if (n === 0) return;
    const waveHeight = height * 0.72;
    const mid = waveHeight / 2;
    const amp = mid * 0.85;
    const step = (width - 2 * SIDE) / (2 * n);
    g.moveTo(SIDE, mid - wave[0]! * amp);
    for (let i = 1; i <= 2 * n; i++) g.lineTo(SIDE + i * step, mid - wave[i % n]! * amp);
    g.stroke({ ...style, join: 'bevel' });
  }

  function drawGrid(): void {
    const waveHeight = height * 0.72;
    grid
      .clear()
      .moveTo(SIDE, waveHeight / 2)
      .lineTo(width - SIDE, waveHeight / 2)
      .moveTo(width / 2, 0)
      .lineTo(width / 2, waveHeight)
      .stroke({ width: 1, color: colours.grid, alpha: 0.16, join: 'round' });
  }

  function drawBars(): void {
    bars.clear();
    const count = shownBars.length;
    if (count === 0) return;
    const barWidth = (width - 2 * SIDE - GAP * (count - 1)) / count;
    if (barWidth <= 0) return;
    const area = height * 0.22;
    for (let i = 0; i < count; i++) {
      const h = Math.sqrt(Math.max(0, shownBars[i]!)) * area;
      bars.rect(SIDE + i * (barWidth + GAP), height - h, barWidth, h);
    }
    bars.fill({ color: colours.bars });
  }

  function drawPlayhead(sounding: boolean): void {
    playhead.clear();
    const n = shownWave.length;
    if (!sounding || n === 0) return;
    const at = dot * n;
    const i = Math.floor(at);
    const a = shownWave[i % n]!;
    const value = a + (shownWave[(i + 1) % n]! - a) * (at - i);
    const mid = (height * 0.72) / 2;
    playhead
      .circle(SIDE + (dot * (width - 2 * SIDE)) / 2, mid - value * mid * 0.85, 5)
      .fill({ color: colours.playhead });
  }

  // The loop sweeps through waves that only go forward. A There and back table holds those in its
  // first half, at twice the spacing.
  function followedRow(): number {
    if (reducedMotion || sweeps === 0 || tableCount < 2) return -1;
    const phase = getLoopPhase();
    if (phase <= 0) return -1;
    const place = sweepPlace(phase, sweeps);
    return Math.round(place * (returns ? tableCount / 2 : tableCount - 1));
  }

  app.ticker.add((ticker: Ticker) => {
    const dt = ticker.deltaMS;
    const resized = app.screen.width !== width || app.screen.height !== height;
    width = app.screen.width;
    height = app.screen.height;

    sinceRender += dt;
    if (resized) waveStale = true;

    const amount = 1 - Math.exp(-dt / 60);
    const waveMoving = ease(shownWave, targetWave, amount);
    const barsMoving = ease(shownBars, targetBars, amount);

    if (ghostWave) {
      ghostAge += dt;
      if (ghostAge >= GHOST_MS) ghostWave = null;
    }

    const showTable = view === 'table' && !terrain.empty;
    const showLoop = view === 'loop' && !loop.empty;
    const showWave = !showTable && !showLoop;
    const loopPhase = showLoop && !reducedMotion ? getLoopPhase() : 0;
    const sounding = showWave && !reducedMotion && getPhase() > 0;
    if (sounding) dot = (dot + (dt / 1000) * DOT_CYCLES_PER_SECOND) % 2;
    const row = showTable ? followedRow() : -1;

    const urgent = dirty || resized || (showWave && waveStale);
    const playheadMoved =
      sounding ||
      sounding !== drawnSounding ||
      loopPhase !== drawnLoopPhase ||
      row !== drawnRow ||
      (showTable && positionMoved);
    if (!urgent && (!playheadMoved || sinceRender < PLAYHEAD_FRAME_MS)) return;
    if (width <= 0 || height <= 0) return;
    dirty = false;
    drawnSounding = sounding;
    drawnLoopPhase = loopPhase;
    positionMoved = false;
    drawnRow = row;
    sinceRender = 0;

    if (resized || gridDirty) drawGrid();
    gridDirty = false;
    terrain.container.visible = showTable;
    loop.container.visible = showLoop;
    for (const layer of [grid, still, playhead]) layer.visible = showWave;
    if (!showWave) {
      if (showTable) {
        terrain.setPosition(row < 0 ? position : row / (tableCount - 1));
        terrain.draw(width, height);
      } else loop.draw(width, height, loopPhase);
      app.render();
      return;
    }
    if (waveStale) {
      const animating = waveMoving || barsMoving || ghostWave !== null;
      drawBars();
      ghost.clear();
      if (ghostWave) {
        const alpha = 0.25 * (1 - ghostAge / GHOST_MS);
        strokeWave(ghost, ghostWave, { width: 3, color: colours.trace, alpha });
      }
      trace.clear();
      strokeWave(trace, shownWave, { width: 10, color: colours.trace, alpha: 0.14 });
      strokeWave(trace, shownWave, { width: 3, color: colours.trace, alpha: 1 });
      // Before the first frame there is nothing to cache.
      still.cacheAsTexture(animating || shownWave.length === 0 ? false : { antialias: true });
      waveStale = animating;
    }
    drawPlayhead(sounding);
    app.render();
  });

  // A restored context has lost what the cached textures held. Pixi listens first, so it is
  // ready again by the time this runs.
  function redrawAll(): void {
    terrain.invalidate();
    loop.invalidate();
    waveStale = true;
    gridDirty = true;
    dirty = true;
  }
  app.canvas.addEventListener('webglcontextrestored', redrawAll);

  return {
    update(frame) {
      if (destroyed) return;
      const now = performance.now();
      const continuous = now - lastUpdate < GHOST_GAP_MS;
      lastUpdate = now;
      if (!reducedMotion && !continuous && targetWave.length > 0) {
        ghostWave = targetWave;
        ghostAge = 0;
      }
      targetWave = frame.wave.slice();
      targetBars = frame.harmonics.slice();
      if (reducedMotion || shownWave.length !== targetWave.length) {
        shownWave = reducedMotion ? targetWave.slice() : new Float64Array(targetWave.length);
      }
      if (reducedMotion || shownBars.length !== targetBars.length) {
        shownBars = reducedMotion ? targetBars.slice() : new Float64Array(targetBars.length);
      }
      // Not `dirty`: the other views do not show this data.
      waveStale = true;
    },
    setTable(t) {
      if (destroyed) return;
      terrain.setTable(t);
      tableCount = t?.count ?? 0;
      dirty = true;
    },
    setPosition(p) {
      if (destroyed) return;
      position = p;
      positionMoved = true;
    },
    setPeaks(peaks) {
      if (destroyed) return;
      loop.setPeaks(peaks);
      dirty = true;
    },
    setSweeps(n, thereAndBack) {
      sweeps = n;
      returns = thereAndBack;
    },
    setView(v) {
      view = v;
      dirty = true;
    },
    setColours(c) {
      if (destroyed) return;
      terrain.setColours(c);
      loop.setColours(c);
      colours = c;
      waveStale = true;
      dirty = true;
      gridDirty = true;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer.disconnect();
      app.canvas.removeEventListener('webglcontextrestored', redrawAll);
      still.cacheAsTexture(false);
      terrain.release();
      loop.release();
      app.destroy(true, { children: true });
    },
  };
}
