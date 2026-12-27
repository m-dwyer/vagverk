import { describe, expect, it } from 'vitest';
import { analyse } from '../src/dsp/fft.ts';
import type { Tone } from '../src/dsp/render.ts';
import { renderTone } from '../src/dsp/render.ts';
import {
  BAR_COUNT,
  layOut,
  MIP_LEVELS,
  MIP_SIZE,
  renderWaves,
  SHAPE_POINTS,
  tableData,
} from '../src/dsp/table.ts';
import { midiToHz, planLoop } from '../src/model/pitch.ts';
import type { Recipe } from '../src/model/recipe.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeTable } from '../src/model/table.ts';

const PEAK = 10 ** (-0.3 / 20);

const start = makeRecipe({ source: 'saw', params: { cutoff: 0.35, reso: 0.5 } });
const end = makeRecipe({ source: 'saw', params: { cutoff: 0.9, reso: 0.5, drive: 0.4 } });

function maxDifference(a: Float64Array, b: Float64Array): number {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
}

function shapeOf({ spectrum }: Tone): number[] {
  const magnitudes = Array.from({ length: 64 }, (_, i) =>
    Math.hypot(spectrum.re[i + 1]!, spectrum.im[i + 1]!),
  );
  const norm = Math.hypot(...magnitudes);
  return magnitudes.map((m) => m / norm);
}

function distance(a: Tone, b: Tone): number {
  const other = shapeOf(b);
  return Math.hypot(...shapeOf(a).map((m, i) => m - other[i]!));
}

function largestStep(x: Float64Array): number {
  let max = 0;
  for (let i = 1; i < x.length; i++) max = Math.max(max, Math.abs(x[i]! - x[i - 1]!));
  return max;
}

describe('renderWaves', () => {
  it('runs from the start sound to the end sound', () => {
    const tones = [...renderWaves(start, end, makeTable({ motion: 1, waves: 8 }))];
    expect(tones).toHaveLength(8);
    expect(tones[0]).toEqual(renderTone(start));
    const magnitudes = ({ re, im }: Tone['spectrum']) => re.map((v, k) => Math.hypot(v, im[k]!));
    const last = magnitudes(tones[7]!.spectrum);
    expect(maxDifference(last, magnitudes(renderTone(end).spectrum))).toBeLessThan(1e-9);
  });

  it('moves in steps smaller than the whole journey', () => {
    const tones = [...renderWaves(start, end, makeTable({ motion: 1, waves: 64 }))];
    const whole = distance(tones[0]!, tones[63]!);
    for (let i = 1; i < tones.length; i++) {
      expect(distance(tones[i - 1]!, tones[i]!)).toBeLessThan(whole);
    }
  });

  for (const morph of ['sweep', 'blend'] as const) {
    it(`stays aligned between different sources with ${morph}`, () => {
      const sine = makeRecipe({ source: 'sine' });
      const table = makeTable({ motion: 1, waves: 8, morph });
      for (const { spectrum } of renderWaves(sine, makeRecipe({ source: 'saw' }), table)) {
        expect(spectrum.re.every((v) => Number.isFinite(v))).toBe(true);
        expect(spectrum.im.every((v) => Number.isFinite(v))).toBe(true);
        // Harmonic 1 rising at sample 0 has the phase of a sine.
        const turn = Math.atan2(spectrum.re[1]!, -spectrum.im[1]!) / (2 * Math.PI);
        expect(Math.abs(turn)).toBeLessThan(0.02);
      }
    });
  }
});

describe('coherence between neighbouring waves', () => {
  const sweep = (from: Recipe, to: Recipe) => [
    ...renderWaves(from, to, makeTable({ motion: 1, waves: 64 })),
  ];

  const magnitudes = ({ spectrum: { re, im } }: Tone) => re.map((v, k) => Math.hypot(v, im[k]!));

  const unit = (x: Float64Array) => {
    const norm = Math.hypot(...x);
    return x.map((v) => v / norm);
  };

  it('never flips a folded square', () => {
    const square = (fold: number) => makeRecipe({ source: 'pulse', params: { colour: 0, fold } });
    const tones = sweep(square(0), square(0.85));
    for (let i = 1; i < tones.length; i++) {
      const a = tones[i - 1]!.spectrum;
      const b = tones[i]!.spectrum;
      const dot = a.re.reduce((sum, v, k) => sum + v * b.re[k]! + a.im[k]! * b.im[k]!, 0);
      expect(dot).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps the phase of the fundamental under a sub', () => {
    const sine = (fold: number) =>
      makeRecipe({ source: 'sine', params: { colour: 0, fold, sub: 0.5 } });
    const tones = sweep(sine(0), sine(0.85));
    const phase = ({ spectrum: { re, im } }: Tone) => Math.atan2(im[1]!, re[1]!);
    for (const tone of tones) {
      expect(Math.abs(phase(tone) - phase(tones[0]!))).toBeLessThan(1e-9);
      const fundamental = Math.hypot(tone.spectrum.re[1]!, tone.spectrum.im[1]!);
      expect(fundamental).toBeGreaterThanOrEqual(0.4 * tone.reference);
    }
  });

  it('sweeps stretch without jumps', () => {
    const saw = (stretch: number) => makeRecipe({ source: 'saw', params: { stretch } });
    const waves = sweep(saw(0), saw(0.6)).map(({ spectrum: { re, im } }) =>
      unit(Float64Array.of(...re, ...im)),
    );
    for (let i = 1; i < waves.length; i++) {
      const a = waves[i - 1]!;
      const kept = waves[i]!.reduce((sum, v, k) => sum + ((v + a[k]!) / 2) ** 2, 0);
      expect(kept).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('still ends on the end sound with sub and pins', () => {
    const pinned = (cutoff: number, pin: number) =>
      makeRecipe({
        source: 'saw',
        params: { cutoff, sub: 0.5 },
        pins: makeRecipe().pins.map((_, i) => (i < 3 ? pin : null)),
      });
    const from = pinned(0.35, 0.8);
    const to = pinned(0.9, 0.3);
    const last = sweep(from, to).at(-1)!;
    expect(maxDifference(magnitudes(last), magnitudes(renderTone(to)))).toBeLessThan(1e-9);
  });

  it('still ends on the end sound with stretch', () => {
    const to = makeRecipe({ source: 'saw', params: { cutoff: 0.9, stretch: 0.6 } });
    const last = sweep(start, to).at(-1)!;
    // Crossfaded families come out at unit loudness, so only the shape can be compared.
    const difference = maxDifference(unit(magnitudes(last)), unit(magnitudes(renderTone(to))));
    expect(difference).toBeLessThan(1e-9);
  });
});

describe('layOut', () => {
  const tones = [...renderWaves(start, end, makeTable({ motion: 1, waves: 8 }))];
  const { length, cycles } = planLoop(start.midi, 48000);

  for (const level of ['matched', 'peak'] as const) {
    it(`joins clean waves at ${level} level`, () => {
      const out = layOut(tones, length, cycles, level, true);
      expect(out.length).toBe(8 * length);
      const waves = tones.map((_, i) => out.subarray(i * length, (i + 1) * length));
      waves.forEach((wave, i) => {
        const mean = wave.reduce((sum, v) => sum + v, 0) / length;
        expect(Math.abs(mean)).toBeLessThan(1e-9);
        const peak = wave.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
        expect(peak).toBeLessThanOrEqual(PEAK + 1e-9);
        expect(Math.abs(wave[0]!)).toBeLessThan(0.25);
        const next = waves[i + 1];
        if (!next) return;
        const step = Math.abs(next[0]! - wave[length - 1]!);
        expect(step).toBeLessThanOrEqual(1.5 * Math.max(largestStep(wave), largestStep(next)));
      });
    });
  }
});

describe('tableData', () => {
  it('holds band-limited mips, shapes and bars', () => {
    const tones = [...renderWaves(start, end, makeTable({ motion: 1, waves: 4 }))];
    const hz = midiToHz(60);
    const data = tableData(tones, hz);
    expect(data.count).toBe(4);
    expect(data.mips.length).toBe(4 * MIP_LEVELS * MIP_SIZE);
    expect(data.shapes.length).toBe(4 * SHAPE_POINTS);
    expect(data.bars.length).toBe(4 * BAR_COUNT);
    for (const array of [data.mips, data.shapes, data.bars]) {
      expect(array.every((v) => Number.isFinite(v))).toBe(true);
    }

    for (let level = 0; level < MIP_LEVELS; level++) {
      const limit = Math.min(1000, Math.floor(23000 / (hz * 2 ** level)));
      const offset = level * MIP_SIZE;
      const wave = Float64Array.from(data.mips.subarray(offset, offset + MIP_SIZE));
      const { re, im } = analyse(wave, MIP_SIZE / 2 - 1);
      for (let k = limit + 1; k < re.length; k++) {
        expect(Math.hypot(re[k]!, im[k]!)).toBeLessThan(1e-6);
      }
    }
  });
});
