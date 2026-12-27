import { describe, expect, it } from 'vitest';
import { CYCLE_POINTS, decodeCycles, encodeCycles } from '../src/dsp/cycles.ts';
import type { Tone } from '../src/dsp/render.ts';
import { renderTone } from '../src/dsp/render.ts';
import { peakNormalise, renderSource, WORK } from '../src/dsp/sources.ts';
import { renderWaves } from '../src/dsp/table.ts';
import { randomise } from '../src/model/randomise.ts';
import type { LockId } from '../src/model/recipe.ts';
import { canonicalRecipe, hashRecipe, makeRecipe, parseRecipe } from '../src/model/recipe.ts';
import { autoEnd, makeTable } from '../src/model/table.ts';

const cycleOf = (shape: (p: number) => number) =>
  Float64Array.from({ length: CYCLE_POINTS }, (_, n) => shape(n / CYCLE_POINTS));
const harmonic = (k: number) => (p: number) => Math.sin(2 * Math.PI * k * p);
const several = encodeCycles([1, 2, 3, 4].map((k) => cycleOf(harmonic(k))))!;
const single = encodeCycles([cycleOf(harmonic(2))])!;

function maxDifference(a: Float64Array, b: Float64Array): number {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
}

function unit(values: number[]): number[] {
  const norm = Math.hypot(...values);
  return values.map((v) => v / norm);
}

describe('encodeCycles and decodeCycles', () => {
  it('round trips within Int16 precision', () => {
    const cycle = cycleOf((p) => 3 + 2 * Math.sin(2 * Math.PI * p));
    const decoded = decodeCycles(encodeCycles([cycle, cycle])!)!;
    expect(decoded.count).toBe(2);
    const expected = cycleOf(harmonic(1));
    for (const i of [0, 1]) {
      const got = decoded.data.subarray(i * CYCLE_POINTS, (i + 1) * CYCLE_POINTS);
      expect(maxDifference(got, expected)).toBeLessThan(1 / 32767);
    }
  });

  it('rejects what it cannot hold', () => {
    const good = cycleOf(harmonic(1));
    expect(encodeCycles([])).toBeNull();
    expect(encodeCycles([good.subarray(1)])).toBeNull();
    expect(encodeCycles([cycleOf(() => 0.5)])).toBeNull();
    expect(encodeCycles([cycleOf((p) => (p === 0 ? Number.NaN : p))])).toBeNull();
    expect(encodeCycles(Array.from({ length: 33 }, () => good))).toBeNull();
    const text = encodeCycles([good])!;
    for (const bad of ['', 'abc', '!!!!', text.slice(4), `${text} `, btoa('\0'.repeat(1024))]) {
      expect(decodeCycles(bad), bad.slice(0, 8)).toBeNull();
    }
  });
});

describe('the own source', () => {
  const render = (own: string | null, colour: number) =>
    renderSource('own', { colour, ratio: 2, hz: 65.41, seed: 1, own });

  it('plays a one-cycle saw like the built-in saw', () => {
    const own = encodeCycles([cycleOf((p) => (p === 0 ? 0 : 2 * p - 1))]);
    const spectrum = (tone: Tone) =>
      unit(
        Array.from({ length: 100 }, (_, i) => [
          tone.spectrum.re[i + 1]!,
          tone.spectrum.im[i + 1]!,
        ]).flat(),
      );
    const mine = spectrum(renderTone(makeRecipe({ source: 'own', midi: 36, own })));
    const saw = spectrum(renderTone(makeRecipe({ source: 'saw', midi: 36 })));
    const error = mine.reduce((sum, v, i) => sum + (v - saw[i]!) ** 2, 0);
    expect(10 * Math.log10(error)).toBeLessThan(-40);
  });

  it('runs through several cycles with colour', () => {
    const wave = (shape: (p: number) => number) =>
      peakNormalise(Float64Array.from({ length: WORK }, (_, n) => shape(n / WORK)));
    expect(maxDifference(render(several, 0), wave(harmonic(1)))).toBeLessThan(1e-3);
    expect(maxDifference(render(several, 1), wave(harmonic(4)))).toBeLessThan(1e-3);
    const middle = wave((p) => (harmonic(2)(p) + harmonic(3)(p)) / 2);
    expect(maxDifference(render(several, 0.5), middle)).toBeLessThan(1e-3);
  });

  it('is a sine without data', () => {
    expect(renderTone(makeRecipe({ source: 'own' }))).toEqual(
      renderTone(makeRecipe({ source: 'sine' })),
    );
  });
});

describe('own data in recipes', () => {
  it('counts in the hash only when a source uses it', () => {
    const plain = makeRecipe();
    expect(canonicalRecipe(plain)).not.toContain('|O');
    expect(hashRecipe(makeRecipe({ own: single }))).toBe(hashRecipe(plain));
    expect(canonicalRecipe(makeRecipe({ own: single }))).toBe(canonicalRecipe(plain));
    for (const used of [
      { source: 'own' },
      { layers: [{ source: 'own' }] },
      { layers: [{ source: 'own', on: false }] },
    ] as const) {
      const without = canonicalRecipe(makeRecipe(used));
      expect(canonicalRecipe(makeRecipe({ ...used, own: single }))).toBe(`${without}|O${single}`);
    }
  });

  it('keeps the recipe and drops invalid data', () => {
    const recipe = makeRecipe({ source: 'own', own: single });
    expect(parseRecipe(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
    for (const own of ['nonsense', 7]) {
      expect(parseRecipe({ ...recipe, own })).toEqual({ ...recipe, own: null });
    }
  });
});

describe('randomising an own wave', () => {
  const recipe = makeRecipe({ source: 'own', own: several });
  const run = (amount: 'nudge' | 'mutate' | 'wild', seed: number, locks: LockId[]) =>
    randomise(recipe, { amount, style: 'acid', seed, locks: new Set(locks) });

  it('keeps the source and its data while the source is locked', () => {
    for (const amount of ['nudge', 'mutate', 'wild'] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = run(amount, seed, ['source']);
        expect(out.source, amount).toBe('own');
        expect(out.own, amount).toBe(several);
      }
    }
  });

  it('carries the data when wild changes the source', () => {
    for (let seed = 1; seed <= 4; seed++) expect(run('wild', seed, []).own).toBe(several);
  });
});

describe('own waves in movement', () => {
  it('moves only colour through several cycles', () => {
    for (const [colour, end] of [
      [0.2, 1],
      [0.8, 0],
    ] as const) {
      const recipe = makeRecipe({ source: 'own', own: several, params: { colour } });
      expect(autoEnd(recipe, 'acid')).toEqual(
        makeRecipe({ ...recipe, params: { ...recipe.params, colour: end } }),
      );
    }
  });

  it('uses the style moves for one cycle', () => {
    const recipe = makeRecipe({ source: 'own', own: single });
    const saw = makeRecipe({ source: 'saw' });
    expect(autoEnd(recipe, 'acid').params).toEqual(autoEnd(saw, 'acid').params);
  });

  it('glides through gently changing cycles', () => {
    const own = encodeCycles(
      Array.from({ length: 8 }, (_, i) =>
        cycleOf((p) => harmonic(1)(p) + (i / 14) * harmonic(2)(p) + (i / 21) * harmonic(3)(p)),
      ),
    );
    const recipe = makeRecipe({ source: 'own', own });
    const table = makeTable({ motion: 1, waves: 64 });
    const waves = Array.from(
      renderWaves(recipe, autoEnd(recipe, 'acid'), table),
      ({ spectrum: { re, im } }) => unit([...re, ...im]),
    );
    for (let i = 1; i < waves.length; i++) {
      const before = waves[i - 1]!;
      const kept = waves[i]!.reduce((sum, v, k) => sum + ((v + before[k]!) / 2) ** 2, 0);
      expect(kept, `waves ${i - 1} and ${i}`).toBeGreaterThanOrEqual(0.95);
    }
  });
});
