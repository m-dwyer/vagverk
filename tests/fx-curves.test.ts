import { describe, expect, it } from 'vitest';
import {
  crushCurve,
  crushSteps,
  driveCurve,
  folderCurve,
  reverbTail,
} from '../src/audio/fx-curves.ts';

const AMOUNTS = [0, 0.25, 0.5, 0.73, 1];

const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

describe('shaper curves', () => {
  it('are finite, odd-symmetric and bounded by 1', () => {
    for (const make of [driveCurve, folderCurve, crushCurve]) {
      for (const amount of AMOUNTS) {
        const curve = make(amount);
        expect(curve.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
        expect(curve.every((v, i) => v + curve[curve.length - 1 - i]! === 0)).toBe(true);
      }
    }
  });

  it('crushes to the stated number of steps each side of a silent middle', () => {
    expect(crushSteps(0)).toBe(128);
    expect(crushSteps(1)).toBe(2);
    for (const amount of AMOUNTS) {
      const curve = crushCurve(amount);
      expect(new Set(curve).size).toBe(2 * crushSteps(amount) + 1);
      const middle = (curve.length - 1) / 2;
      expect(Math.abs(curve[middle]!)).toBe(0);
      expect(Math.abs(curve[middle + 1]!)).toBe(0);
    }
  });
});

describe('reverb tail', () => {
  const [left, right] = reverbTail(48000);

  it('is deterministic, with two different channels of 2.5 s', () => {
    expect(left.length).toBe(120000);
    expect(reverbTail(48000)).toEqual([left, right]);
    expect(left).not.toEqual(right);
  });

  it('decays, has no offset and is bounded by 1', () => {
    for (const channel of [left, right]) {
      expect(rms(channel.subarray(-4800))).toBeLessThan(0.01 * rms(channel.subarray(0, 4800)));
      const mean = channel.reduce((sum, v) => sum + v, 0) / channel.length;
      expect(Math.abs(mean)).toBeLessThan(1e-3);
      expect(channel.every((v) => Math.abs(v) <= 1)).toBe(true);
    }
  });
});
