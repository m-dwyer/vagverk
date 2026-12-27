// Imports nothing from the model: recipe.ts imports this module.
export const CYCLE_POINTS = 512;
export const MAX_CYCLES = 32;

const CYCLE_BYTES = 2 * CYCLE_POINTS;
const MAX_LENGTH = 4 * Math.ceil((MAX_CYCLES * CYCLE_BYTES) / 3);
const FULL = 32767;
const CACHE_LIMIT = 8;

export interface Cycles {
  count: number;
  /** The cycles end to end, each CYCLE_POINTS long. Shared by every caller, so never write it. */
  data: Float64Array;
}

const cache = new Map<string, Cycles>();

/** Base64 of every cycle as Int16, each with its DC removed and scaled to a peak of 1. */
export function encodeCycles(cycles: readonly ArrayLike<number>[]): string | null {
  if (cycles.length === 0 || cycles.length > MAX_CYCLES) return null;
  const view = new DataView(new ArrayBuffer(cycles.length * CYCLE_BYTES));
  for (const [i, cycle] of cycles.entries()) {
    if (cycle.length !== CYCLE_POINTS) return null;
    const x = Float64Array.from(cycle);
    if (!x.every((v) => Number.isFinite(v))) return null;
    const mean = x.reduce((sum, v) => sum + v, 0) / CYCLE_POINTS;
    const peak = x.reduce((max, v) => Math.max(max, Math.abs(v - mean)), 0);
    if (!(peak > 1e-6) || !Number.isFinite(peak)) return null;
    x.forEach((v, n) => {
      view.setInt16(i * CYCLE_BYTES + 2 * n, Math.round(((v - mean) / peak) * FULL), true);
    });
  }
  let binary = '';
  for (const byte of new Uint8Array(view.buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function read(text: string): Cycles | null {
  if (text.length > MAX_LENGTH || text.length % 4 !== 0) return null;
  // atob is lenient about spaces and padding, so the shape is checked first.
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  const binary = atob(text);
  const count = binary.length / CYCLE_BYTES;
  if (!Number.isInteger(count) || count < 1 || count > MAX_CYCLES) return null;
  const view = new DataView(Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer);
  const data = new Float64Array(count * CYCLE_POINTS);
  for (let n = 0; n < data.length; n++) data[n] = view.getInt16(2 * n, true) / FULL;
  for (let i = 0; i < count; i++) {
    const cycle = data.subarray(i * CYCLE_POINTS, (i + 1) * CYCLE_POINTS);
    if (cycle.every((v) => v === cycle[0])) return null;
  }
  return { count, data };
}

export function decodeCycles(text: string): Cycles | null {
  const hit = cache.get(text);
  if (hit) return hit;
  const cycles = read(text);
  if (!cycles) return null;
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(text, cycles);
  return cycles;
}
