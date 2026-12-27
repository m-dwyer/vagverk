import { Container, Graphics } from 'pixi.js';
import type { ScopeColours } from './scope.ts';

export interface TerrainTable {
  count: number;
  shapes: Float32Array; // count waves of equal length, end to end, peak 1
}

export interface Terrain {
  readonly container: Container;
  readonly empty: boolean;
  setTable(table: TerrainTable | null): void;
  setPosition(p: number): void; // 0..1
  setColours(c: ScopeColours): void;
  draw(width: number, height: number): void;
  invalidate(): void; // redraws and caches again at the next draw
  release(): void; // frees the cached texture
}

const SIDE = 24;

export function createTerrain(initialColours: ScopeColours): Terrain {
  const waves = new Graphics();
  const current = new Graphics();
  // Cached as a texture, so that a moving position line does not redraw every wave.
  const still = new Container();
  still.addChild(waves);
  const container = new Container();
  container.addChild(still, current);

  let table: TerrainTable | null = null;
  let colours = initialColours;
  let position = 0;
  let wavesStale = true;
  let currentStale = true;
  let width = 0;
  let height = 0;

  // Flat list of x, y pairs for one wave; wave 0 is at the front.
  function outline(data: TerrainTable, k: number): { points: number[]; floor: number } {
    const d = data.count > 1 ? k / (data.count - 1) : 0;
    const size = data.shapes.length / data.count;
    const left = SIDE + d * 0.2 * width;
    const step = ((width - 2 * SIDE) * 0.8) / (size - 1);
    const base = height * 0.84 - d * height * 0.62;
    const amp = height * 0.13 * (1 - 0.35 * d);
    const points: number[] = [];
    for (let i = 0; i < size; i++) {
      const value = Math.max(-1, Math.min(1, data.shapes[k * size + i]!));
      points.push(left + i * step, base - value * amp);
    }
    return { points, floor: base + amp };
  }

  function line(
    g: Graphics,
    points: readonly number[],
    style: { width: number; color: string; alpha: number },
  ): void {
    g.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!);
    g.stroke({ ...style, join: 'round' });
  }

  function drawWaves(data: TerrainTable): void {
    for (let k = data.count - 1; k >= 0; k--) {
      const { points, floor } = outline(data, k);
      const d = data.count > 1 ? k / (data.count - 1) : 0;
      waves
        .poly([...points, points[points.length - 2]!, floor, points[0]!, floor])
        .fill({ color: colours.screen });
      line(waves, points, { width: 1.5, color: colours.trace, alpha: 0.3 + 0.45 * (1 - d) });
    }
  }

  return {
    container,
    get empty() {
      return table === null;
    },
    setTable(next) {
      table = next && next.count > 0 ? { count: next.count, shapes: next.shapes.slice() } : null;
      wavesStale = true;
      currentStale = true;
    },
    setPosition(p) {
      position = Math.max(0, Math.min(1, p));
      currentStale = true;
    },
    setColours(c) {
      colours = c;
      wavesStale = true;
      currentStale = true;
    },
    draw(nextWidth, nextHeight) {
      if (nextWidth !== width || nextHeight !== height) {
        width = nextWidth;
        height = nextHeight;
        wavesStale = true;
        currentStale = true;
      }
      if (wavesStale) {
        waves.clear();
        if (table) {
          drawWaves(table);
          // Enables the cache, or renews it if it is already on.
          still.cacheAsTexture({ antialias: true });
        }
        wavesStale = false;
      }
      if (currentStale) {
        current.clear();
        if (table) {
          const { points } = outline(table, Math.round(position * (table.count - 1)));
          line(current, points, { width: 3, color: colours.pin, alpha: 1 });
        }
        currentStale = false;
      }
    },
    invalidate() {
      wavesStale = true;
      currentStale = true;
    },
    release() {
      still.cacheAsTexture(false);
    },
  };
}
