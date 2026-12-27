import { describe, expect, it } from 'vitest';
import { loopPeaks, planLong, renderLong, sweepPlace } from '../src/dsp/stack.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import type { Stack } from '../src/model/stack.ts';
import { makeStack } from '../src/model/stack.ts';
import type { Sound, Table } from '../src/model/table.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';

const RATE = 48000;
const PEAK = 10 ** (-0.3 / 20);
const MATCHED_RMS = 10 ** (-9 / 20);

const saw = makeRecipe({ source: 'saw', midi: 36 });
const sine = makeRecipe({ source: 'sine', midi: 48 });

function soundOf(stack: Partial<Stack>, recipe = saw, table: Table = NO_TABLE): Sound {
  return { recipe, style: 'acid', table, stack: makeStack({ seconds: 1, ...stack }) };
}

const moving = makeTable({
  motion: 1,
  waves: 8,
  end: makeRecipe({ source: 'saw', params: { cutoff: 1 } }),
});

function rms(x: Float64Array): number {
  return Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
}

function peak(x: Float64Array): number {
  return x.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
}

function largestStep(x: Float64Array): number {
  let max = 0;
  for (let n = 1; n < x.length; n++) max = Math.max(max, Math.abs(x[n]! - x[n - 1]!));
  return max;
}

describe('sweepPlace', () => {
  it('runs through the table and back once for each sweep', () => {
    expect([0, 0.25, 0.5, 0.75].map((phase) => sweepPlace(phase, 1))).toEqual([0, 0.5, 1, 0.5]);
    expect([0.125, 0.25, 0.5, 0.75].map((phase) => sweepPlace(phase, 2))).toEqual([0.5, 1, 0, 1]);
  });
});

/** The part of the mean square that sits on whole bin k of the loop. */
function power(x: Float64Array, k: number): number {
  let re = 0;
  let im = 0;
  for (let n = 0; n < x.length; n++) {
    const angle = (2 * Math.PI * k * n) / x.length;
    re += x[n]! * Math.cos(angle);
    im += x[n]! * Math.sin(angle);
  }
  return (2 * (re * re + im * im)) / x.length ** 2;
}

describe('planLong', () => {
  it('stays within half a cent at 2 seconds', () => {
    for (let midi = 24; midi <= 84; midi++) {
      const plan = planLong(midi, RATE, 2);
      expect(Number.isInteger(plan.cycles)).toBe(true);
      expect(Number.isInteger(plan.length)).toBe(true);
      expect(Math.abs(plan.cents), `midi ${midi}`).toBeLessThan(0.5);
    }
  });
});

describe('renderLong', () => {
  it('loops without a seam', () => {
    const sound = soundOf({ thick: 0.8, chord: 'minor', wander: 0.5 }, saw, moving);
    const { left, right, plan } = renderLong(sound, RATE, 'matched');
    for (const channel of [left, right]) {
      expect(channel.length).toBe(plan.length);
      const seam = Math.abs(channel[0]! - channel[plan.length - 1]!);
      expect(seam).toBeLessThanOrEqual(1.5 * largestStep(channel));
    }
  });

  it('gives every voice a whole number of cycles', () => {
    const { left, plan } = renderLong(soundOf({ thick: 0.8 }, sine), RATE, 'matched');
    let found = 0;
    for (let k = plan.cycles - 8; k <= plan.cycles + 8; k++) found += power(left, k);
    expect(found / rms(left) ** 2).toBeCloseTo(1, 5);
  });

  it('plays one voice per note of a chord without Thick', () => {
    const { left, plan } = renderLong(soundOf({ chord: 'minor' }, sine), RATE, 'matched');
    const shares = [0, 3, 7].map(
      (interval) => power(left, Math.round(plan.cycles * 2 ** (interval / 12))) / rms(left) ** 2,
    );
    for (const share of shares) expect(share).toBeCloseTo(1 / 3, 2);
    expect(shares.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 5);
  });

  it('is mono at width 0 and balanced stereo when wide', () => {
    const narrow = renderLong(soundOf({ thick: 0.8, width: 0 }), RATE, 'matched');
    expect(narrow.right).toEqual(narrow.left);
    const wide = renderLong(soundOf({ thick: 0.8, width: 0.8 }), RATE, 'matched');
    expect(wide.right).not.toEqual(wide.left);
    expect(Math.abs(20 * Math.log10(rms(wide.left) / rms(wide.right)))).toBeLessThan(2);
  });

  it('levels both channels as one', () => {
    for (const level of ['matched', 'peak'] as const) {
      const { left, right } = renderLong(soundOf({ thick: 0.6 }), RATE, level);
      const highest = Math.max(peak(left), peak(right));
      const loudness = Math.hypot(rms(left), rms(right)) / Math.SQRT2;
      expect(highest).toBeLessThanOrEqual(PEAK + 1e-9);
      if (level === 'peak') {
        expect(highest).toBeCloseTo(PEAK, 9);
      } else {
        expect(loudness).toBeLessThanOrEqual(MATCHED_RMS + 1e-9);
        expect(Math.min(PEAK - highest, MATCHED_RMS - loudness)).toBeLessThan(1e-9);
      }
    }
  });

  it('moves through the table within the loop', () => {
    const dull = makeRecipe({ source: 'saw', midi: 36, params: { cutoff: 0.3 } });
    const { left, plan } = renderLong(soundOf({ thick: 0.3 }, dull, moving), RATE, 'matched');
    const brightness = (from: number) => {
      const part = left.subarray(from, from + 4800);
      const steps = part.map((v, n) => v - (part[n - 1] ?? v));
      return rms(steps) / rms(part);
    };
    expect(brightness(Math.floor(plan.length / 2) - 2400)).toBeGreaterThan(1.5 * brightness(0));
  });

  it('begins a moving loop at the start sound', () => {
    const dull = makeRecipe({ source: 'saw', midi: 36, params: { cutoff: 0.3 } });
    const bright = makeRecipe({ source: 'saw', midi: 36, params: { cutoff: 1 } });
    const opening = (recipe: typeof dull, table = NO_TABLE) => {
      const { left } = renderLong(soundOf({ thick: 0.3 }, recipe, table), RATE, 'matched');
      const part = left.subarray(0, RATE / 10);
      return rms(part.map((v, n) => v - (part[n - 1] ?? v))) / rms(part);
    };
    const first = opening(dull, moving);
    expect(Math.abs(first - opening(dull))).toBeLessThan(Math.abs(first - opening(bright)));
  });

  it('is deterministic for a seed', () => {
    const stack = { thick: 0.7, wander: 0.4 };
    const first = renderLong(soundOf(stack), RATE, 'matched');
    expect(renderLong(soundOf(stack), RATE, 'matched')).toEqual(first);
    const other = renderLong(soundOf(stack, makeRecipe({ ...saw, seed: 2 })), RATE, 'matched');
    expect(other.left).not.toEqual(first.left);
  });
});

describe('loopPeaks', () => {
  it('gives the range of each channel per column', () => {
    const peaks = loopPeaks([0, 1, -1, 0.5], [0.25, 0, 0, -0.5], 2);
    expect(Array.from(peaks)).toEqual([0, 1, 0, 0.25, -1, 0.5, -0.5, 0]);
  });
});
