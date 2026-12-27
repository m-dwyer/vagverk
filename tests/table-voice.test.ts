import { describe, expect, it } from 'vitest';
import { TableVoice, type VoiceTable } from '../src/audio/table-voice.ts';
import { MIP_LEVELS, MIP_SIZE } from '../src/dsp/table.ts';

const RATE = 48000;
const HZ = 200;

/** Wave w is a sine at harmonics[w]; level L is scaled by levels[L]. */
function makeTable(harmonics = [1, 2], levels = [1, 1, 1]): VoiceTable {
  const mips = new Float32Array(harmonics.length * MIP_LEVELS * MIP_SIZE);
  harmonics.forEach((harmonic, w) => {
    levels.forEach((gain, level) => {
      for (let s = 0; s < MIP_SIZE; s++) {
        mips[(w * MIP_LEVELS + level) * MIP_SIZE + s] =
          gain * Math.sin((2 * Math.PI * harmonic * s) / MIP_SIZE);
      }
    });
  });
  return { count: harmonics.length, mips, hz: HZ };
}

function makeVoice(table = makeTable()): TableVoice {
  const voice = new TableVoice(RATE);
  voice.setTable(table);
  return voice;
}

function run(voice: TableVoice, samples: number, position: number, hz = HZ): Float32Array {
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i += 128) voice.render(out.subarray(i, i + 128), hz, position);
  return out;
}

const risingCrossings = (x: Float32Array) =>
  x.reduce((n, value, i) => n + (i > 0 && x[i - 1]! <= 0 && value > 0 ? 1 : 0), 0);

function magnitude(x: Float32Array, hz: number): number {
  let re = 0;
  let im = 0;
  for (let n = 0; n < x.length; n++) {
    re += x[n]! * Math.cos((2 * Math.PI * hz * n) / RATE);
    im += x[n]! * Math.sin((2 * Math.PI * hz * n) / RATE);
  }
  return (2 * Math.hypot(re, im)) / x.length;
}

const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0);

const largestStep = (x: Float32Array) =>
  x.reduce((max, v, i) => (i > 0 ? Math.max(max, Math.abs(v - x[i - 1]!)) : max), 0);

describe('TableVoice', () => {
  it('plays the wave at the position at the requested pitch', () => {
    expect(Math.abs(risingCrossings(run(makeVoice(), RATE, 0)) - HZ)).toBeLessThanOrEqual(1);
    expect(Math.abs(risingCrossings(run(makeVoice(), RATE, 1)) - 2 * HZ)).toBeLessThanOrEqual(1);
  });

  it('mixes neighbouring waves when smooth', () => {
    const out = run(makeVoice(), RATE, 0.5);
    expect(magnitude(out, HZ)).toBeCloseTo(0.5, 3);
    expect(magnitude(out, 2 * HZ)).toBeCloseTo(0.5, 3);
  });

  it('takes the nearest wave when stepped', () => {
    const voice = makeVoice();
    voice.setSmooth(false);
    const out = run(voice, RATE, 0.4);
    expect(magnitude(out, HZ)).toBeCloseTo(1, 3);
    expect(magnitude(out, 2 * HZ)).toBeCloseTo(0, 3);
  });

  it('raises the mip level with frequency', () => {
    const table = makeTable([1, 2], [1, 0.5, 0.25]);
    const at = (hz: number) => peak(run(makeVoice(table), 4800, 0, hz));
    expect(at(HZ)).toBeCloseTo(1, 2);
    expect(at(HZ * 1.5)).toBeCloseTo(0.5, 2);
    expect(at(HZ * 3)).toBeCloseTo(0.25, 2);
    expect(at(HZ * 8)).toBeCloseTo(0.25, 2);
  });

  it('changes table mid-note without a click, even when changed again during the fade', () => {
    const voice = makeVoice();
    const before = run(voice, 1000, 0);
    voice.setTable(makeTable([2, 1]));
    const during = run(voice, 256, 0);
    voice.setTable(makeTable([1, 2]));
    const after = run(voice, 4096, 0);
    const all = Float32Array.from([...before, ...during, ...after]);
    const normal = largestStep(run(makeVoice(makeTable([2, 1])), 4800, 0));
    expect(largestStep(all)).toBeLessThanOrEqual(1.5 * normal);
  });

  it('scans there and back, then holds until the position changes', () => {
    const voice = makeVoice();
    run(voice, 128, 0);
    voice.setScan(1);
    run(voice, RATE / 2, 0);
    expect(voice.position).toBeCloseTo(1, 3);
    run(voice, RATE / 2, 0);
    expect(voice.position).toBeCloseTo(0, 3);
    run(voice, RATE / 4, 0);
    voice.setScan(0);
    run(voice, 4800, 0);
    expect(voice.position).toBeCloseTo(0.5, 3);
    run(voice, 4800, 0.8);
    expect(voice.position).toBeCloseTo(0.8, 3);
  });

  it('takes an unchanged position again after a seek', () => {
    const voice = makeVoice();
    run(voice, 128, 0);
    voice.setScan(1);
    run(voice, RATE / 4, 0);
    voice.setScan(0);
    voice.seek();
    run(voice, 4800, 0);
    expect(voice.position).toBeCloseTo(0, 3);
  });

  it('stays finite and within the table peak', () => {
    const voice = makeVoice(makeTable([1, 2, 3, 5]));
    voice.setScan(7);
    for (const [hz, position] of [
      [0, 0],
      [33.3, -1],
      [1234.5, 0.3],
      [20000, 2],
    ] as const) {
      const out = run(voice, 4800, position, hz);
      expect(out.every(Number.isFinite)).toBe(true);
      expect(peak(out)).toBeLessThanOrEqual(1 + 1e-6);
      voice.setTable(makeTable([3, 1]));
      voice.setSmooth(false);
    }
  });
});
