import { describe, expect, it } from 'vitest';
import { CYCLE_POINTS } from '../src/dsp/cycles.ts';
import { analyse } from '../src/dsp/fft.ts';
import { detectPitch, extractCycles, trimSilence } from '../src/dsp/import.ts';
import { createRng } from '../src/dsp/rng.ts';
import { centsBetween } from '../src/model/pitch.ts';

const RATE = 48000;

function signal(seconds: number, f: (t: number) => number, rate = RATE): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => f(i / rate));
}

const saw = (hz: number, t: number): number => 2 * ((hz * t) % 1) - 1;

function noisySaw(rate = RATE): Float32Array {
  const rng = createRng(1);
  return signal(2, (t) => 0.8 * saw(110, t) + 0.01 * (rng() - 0.5), rate);
}

// harmonics fade in over two seconds
const rising = signal(2, (t) => {
  const r = 0.2 + 0.35 * t;
  let sum = 0;
  for (let k = 1; k <= 30; k++) sum += (r ** (k - 1) / k) * Math.sin(2 * Math.PI * 110 * k * t);
  return 0.4 * sum;
});

const magnitudes = (cycle: Float64Array): number[] => {
  const { re, im } = analyse(cycle, 100);
  return Array.from(re, (v, k) => Math.hypot(v, im[k]!));
};

function correlation(a: Float64Array, b: Float64Array): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return ab / Math.sqrt(aa * bb);
}

const whole = { hz: 110, from: 0, to: 1, count: 8 };

describe('detectPitch', () => {
  const expectPitch = (x: Float32Array, hz: number, rate = RATE): void => {
    const guess = detectPitch(x, rate);
    expect(guess).not.toBeNull();
    expect(Math.abs(centsBetween(guess!.hz, hz))).toBeLessThan(5);
    expect(guess!.clarity).toBeGreaterThan(0.7);
    expect(guess!.clarity).toBeLessThanOrEqual(1);
  };

  it('finds a noisy saw at every rate', () => {
    for (const rate of [44100, 48000, 96000]) expectPitch(noisySaw(rate), 110, rate);
  });

  it('finds the middle of a vibrato', () => {
    let phase = 0;
    const x = signal(2, (t) => {
      phase += (220 * 2 ** ((20 * Math.sin(2 * Math.PI * 5 * t)) / 1200)) / RATE;
      return Math.sin(2 * Math.PI * phase);
    });
    expectPitch(x, 220);
  });

  it('is not fooled by a weak fundamental', () => {
    const w = 2 * Math.PI * 130;
    const x = signal(
      1,
      (t) => 0.15 * Math.sin(w * t) + 0.6 * Math.sin(2 * w * t) + 0.25 * Math.sin(3 * w * t),
    );
    expectPitch(x, 130);
  });

  it('finds nothing in noise, silence or a scrap', () => {
    const rng = createRng(2);
    expect(
      detectPitch(
        signal(2, () => rng() * 2 - 1),
        RATE,
      ),
    ).toBeNull();
    expect(detectPitch(new Float32Array(RATE), RATE)).toBeNull();
    expect(
      detectPitch(
        signal(20 / RATE, (t) => saw(3000, t)),
        RATE,
      ),
    ).toBeNull();
  });
});

describe('extractCycles', () => {
  it('keeps the harmonics of a saw, with harmonic 1 rising at the start', () => {
    for (const rate of [44100, 48000, 96000]) {
      const cycles = extractCycles(noisySaw(rate), rate, whole);
      expect(cycles).toHaveLength(8);
      for (const cycle of cycles) {
        expect(cycle).toHaveLength(CYCLE_POINTS);
        expect(cycle.every(Number.isFinite)).toBe(true);
        const found = magnitudes(cycle);
        for (let k = 1; k <= 20; k++) {
          const db = 20 * Math.log10(found[k]! / (1.6 / (Math.PI * k)));
          expect(Math.abs(db), `harmonic ${k} at ${rate}`).toBeLessThan(1);
        }
        const { re, im } = analyse(cycle, 1);
        expect(im[1]!).toBeLessThan(0);
        expect(Math.abs(re[1]!)).toBeLessThan(Math.abs(im[1]!) * 0.01);
      }
    }
  });

  it('follows a slowly brightening sound', () => {
    const cycles = extractCycles(rising, RATE, { ...whole, count: 32 });
    expect(cycles).toHaveLength(32);
    const brightness = cycles.map((cycle) => {
      const found = magnitudes(cycle);
      return found.reduce((sum, v, k) => sum + v * k, 0) / found.reduce((sum, v) => sum + v, 0);
    });
    for (let i = 1; i < cycles.length; i++) {
      expect(correlation(cycles[i - 1]!, cycles[i]!)).toBeGreaterThan(0.95);
      expect(brightness[i]!).toBeGreaterThan(brightness[i - 1]!);
    }
  });

  it('skips silence and narrows to from and to', () => {
    const gap = signal(3, (t) => (t >= 1 && t < 2 ? 0 : saw(110, t)));
    const cycles = extractCycles(gap, RATE, { ...whole, count: 30 });
    expect(cycles.length).toBeGreaterThan(15);
    expect(cycles.length).toBeLessThan(25);

    const early = extractCycles(rising, RATE, { ...whole, from: 0, to: 0.25, count: 1 });
    const late = extractCycles(rising, RATE, { ...whole, from: 0.75, to: 1, count: 1 });
    expect(early).toHaveLength(1);
    expect(magnitudes(late[0]!)[10]!).toBeGreaterThan(magnitudes(early[0]!)[10]! * 10);
  });

  it('gives something for any file with sound, and nothing for silence', () => {
    const scrap = signal(20 / RATE, (t) => saw(3000, t));
    expect(extractCycles(scrap, RATE, whole).length).toBeGreaterThan(0);
    const click = new Float32Array(RATE);
    click[0] = 1;
    expect(extractCycles(click, RATE, { ...whole, from: 0.5 })).toHaveLength(1);
    expect(extractCycles(new Float32Array(RATE), RATE, whole)).toEqual([]);
  });
});

describe('trimSilence', () => {
  it('cuts the quiet ends', () => {
    const x = new Float32Array(100);
    x.fill(0.5, 25, 75);
    x[10] = 0.001;
    expect(trimSilence(x)).toEqual({ from: 0.25, to: 0.75 });
    expect(trimSilence(new Float32Array(10))).toEqual({ from: 0, to: 1 });
  });
});
