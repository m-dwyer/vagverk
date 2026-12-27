import { describe, expect, it } from 'vitest';
import type { MadeWave, MakeResult } from '../src/batch/make.ts';
import { makeSet } from '../src/batch/make.ts';
import { difference, profileWave } from '../src/batch/measure.ts';
import { parseSet } from '../src/batch/set.ts';

function make(entry: object): MakeResult {
  const result = parseSet({ sounds: [entry] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return makeSet(result.set);
}

let subs: MakeResult | undefined;
const manySubs = () => {
  subs ??= make({ style: 'sub', count: 24 });
  return subs;
};

describe('makeSet filling a count', () => {
  it('fills with close sounds and says so', () => {
    const { made, notes } = manySubs();
    expect(made).toHaveLength(24);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.message).toMatch(/^\d+ of 24 are close to another one\./);
  });

  it('fills nudges without a note', () => {
    const { made, notes } = make({ style: 'stab', amount: 'nudge', count: 24 });
    expect(made).toHaveLength(24);
    expect(notes).toEqual([]);
  });

  it('stays strict when distinct is set', () => {
    const { made, notes } = make({ style: 'sub', count: 24, distinct: 0.05 });
    expect(made.length).toBeLessThan(24);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.message).toMatch(/^Made \d+ of 24: /);
    const profiles = (made as MadeWave[]).map((m) => profileWave(m.sound));
    profiles.forEach((a, i) => {
      for (const b of profiles.slice(i + 1)) expect(difference(a, b)).toBeGreaterThanOrEqual(0.05);
    });
  });

  it('starts a larger count with the sounds of a smaller one', () => {
    expect(make({ style: 'sub', count: 8 }).made).toEqual(manySubs().made.slice(0, 8));
  });
});
