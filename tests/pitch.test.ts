import { describe, expect, it } from 'vitest';
import { displayNote, elektronNote, planLoop } from '../src/model/pitch.ts';

describe('note names', () => {
  it('uses Elektron octave numbering', () => {
    expect(elektronNote(60)).toBe('C5');
    expect(elektronNote(36)).toBe('C3');
    expect(elektronNote(37)).toBe('Cs3');
    expect(displayNote(37)).toBe('C♯3');
  });
});

describe('planLoop', () => {
  it('fits C3 at 48 kHz in one cycle', () => {
    const plan = planLoop(36, 48000);
    expect(plan.cycles).toBe(1);
    expect(plan.length).toBe(734);
    expect(plan.cents).toBeCloseTo(-0.3, 1);
  });

  it('uses several cycles for high notes', () => {
    expect(planLoop(72, 48000).cycles).toBeGreaterThan(1);
  });

  it('is long enough and in tune for every supported note and rate', () => {
    for (const sampleRate of [44100, 48000, 96000]) {
      for (let midi = 12; midi <= 84; midi++) {
        const plan = planLoop(midi, sampleRate);
        expect(plan.length).toBeGreaterThanOrEqual(96);
        expect(Math.abs(plan.cents), `midi ${midi} at ${sampleRate}`).toBeLessThanOrEqual(2);
      }
    }
  });
});
