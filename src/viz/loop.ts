import { Container, Graphics } from 'pixi.js';
import type { ScopeColours } from './scope.ts';

export interface LoopView {
  readonly container: Container;
  readonly empty: boolean;
  setPeaks(peaks: Float32Array | null): void; // per column: minL, maxL, minR, maxR
  setColours(c: ScopeColours): void;
  draw(width: number, height: number, phase: number): void; // phase 0 hides the playhead
  invalidate(): void; // redraws and caches again at the next draw
  release(): void; // frees the cached texture
}

const SIDE = 24;

export function createLoop(initialColours: ScopeColours): LoopView {
  const columns = new Graphics();
  const playhead = new Graphics();
  // Cached as a texture, so that a moving playhead does not redraw every column.
  const still = new Container();
  still.addChild(columns);
  const container = new Container();
  container.addChild(still, playhead);

  let peaks: Float32Array | null = null;
  let colours = initialColours;
  let stale = true;
  let width = 0;
  let height = 0;

  function drawColumns(data: Float32Array): void {
    const count = data.length / 4;
    const step = (width - 2 * SIDE) / count;
    const amp = height * 0.25 * 0.9;
    const mids = [height * 0.25, height * 0.75];
    for (const mid of mids) columns.moveTo(SIDE, mid).lineTo(width - SIDE, mid);
    columns.stroke({ width: 1, color: colours.grid, alpha: 0.16 });
    for (const [channel, mid] of mids.entries()) {
      for (let i = 0; i < count; i++) {
        const at = i * 4 + channel * 2;
        const low = Math.max(-1, data[at]!);
        const high = Math.min(1, data[at + 1]!);
        columns.rect(SIDE + i * step, mid - high * amp, step, Math.max(1, (high - low) * amp));
      }
    }
    columns.fill({ color: colours.trace, alpha: 0.85 });
  }

  return {
    container,
    get empty() {
      return peaks === null;
    },
    setPeaks(next) {
      peaks = next && next.length >= 4 ? next.slice() : null;
      stale = true;
    },
    setColours(c) {
      colours = c;
      stale = true;
    },
    draw(nextWidth, nextHeight, phase) {
      if (nextWidth !== width || nextHeight !== height) {
        width = nextWidth;
        height = nextHeight;
        stale = true;
      }
      if (stale) {
        columns.clear();
        if (peaks) {
          drawColumns(peaks);
          // Enables the cache, or renews it if it is already on.
          still.cacheAsTexture({ antialias: true });
        }
        stale = false;
      }
      playhead.clear();
      if (phase > 0) {
        playhead
          .rect(SIDE + phase * (width - 2 * SIDE) - 1, 0, 2, height)
          .fill({ color: colours.pin });
      }
    },
    invalidate() {
      stale = true;
    },
    release() {
      still.cacheAsTexture(false);
    },
  };
}
