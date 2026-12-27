import { describe, expect, it } from 'vitest';
import type { MadeHit, MadeWave } from '../src/batch/make.ts';
import { makeSet } from '../src/batch/make.ts';
import { difference, profileWave } from '../src/batch/measure.ts';
import { parseSet } from '../src/batch/set.ts';
import { CYCLE_POINTS, encodeCycles } from '../src/dsp/cycles.ts';
import { makeRecipe } from '../src/model/recipe.ts';

function make(sounds: object[], top: object = {}) {
  const result = parseSet({ ...top, sounds });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return makeSet(result.set);
}

const waves = (result: ReturnType<typeof make>) => result.made as MadeWave[];

describe('makeSet', () => {
  it('gives the same result twice', () => {
    const sounds = [
      { count: 3, amount: 'wild' },
      { hits: 'kick', count: 2 },
    ];
    expect(make(sounds)).toEqual(make(sounds));
  });

  it('keeps earlier sounds when entries or counts are added', () => {
    const short = make([{ count: 2 }]).made;
    const long = make([{ count: 4 }, { style: 'sub' }]).made;
    expect(long.slice(0, 2)).toEqual(short);
  });

  it('holds ranges, lists in turn, locks and explicit values', () => {
    const made = waves(
      make([
        {
          count: 4,
          amount: 'wild',
          source: ['saw', 'pulse'],
          params: { cutoff: [0.3, 0.5], drive: 0.2 },
          macros: { bright: 0.3 },
          lock: ['reso'],
          fit: 'filter',
          distinct: 0,
        },
      ]),
    );
    expect(made.map((m) => m.sound.recipe.source)).toEqual(['saw', 'pulse', 'saw', 'pulse']);
    for (const { sound } of made) {
      expect(sound.recipe.params.cutoff).toBeGreaterThanOrEqual(0.3);
      expect(sound.recipe.params.cutoff).toBeLessThanOrEqual(0.5);
      expect(sound.recipe.params.drive).toBe(0.2);
      expect(sound.recipe.macros.bright).toBe(0.3);
    }
    expect(made.map((m) => m.name)).toEqual(['Acid 01', 'Acid 02', 'Acid 03', 'Acid 04']);
  });

  it('honours distinct and says when it cannot', () => {
    const apart = waves(make([{ count: 4, amount: 'wild', distinct: 0.1 }]));
    const profiles = apart.map((m) => profileWave(m.sound));
    profiles.forEach((a, i) => {
      for (const b of profiles.slice(i + 1)) expect(difference(a, b)).toBeGreaterThanOrEqual(0.1);
    });
    const close = make([{ count: 6, amount: 'nudge', distinct: 0.9 }]);
    expect(close.made).toHaveLength(1);
    expect(close.notes[0]?.message).toMatch(/^Made 1 of 6: the rest were too alike\./);
  });

  it('honours keep', () => {
    const none = make([{ count: 2, keep: { seconds: [100, 200] } }]);
    expect(none.made).toHaveLength(0);
    expect(none.notes[0]?.message).toMatch(/^Made 0 of 2: .*"keep"/);
    const kept = waves(make([{ count: 4, amount: 'wild', keep: { brightness: [0.4, 1] } }]));
    for (const { sound } of kept) {
      expect(profileWave(sound).brightness).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('carries through chord, motion, octaves, formula and fit', () => {
    const made = waves(
      make([
        { count: 2, chord: ['min7', 'maj7'], motion: 0.6, octaves: true, amount: 'nudge' },
        { formula: 'sin(2pi*x)', amount: 'none', fit: 'filter' },
      ]),
    );
    expect(made.map((m) => m.sound.stack?.chord)).toEqual(['min7', 'maj7', 'none']);
    expect(made[0]?.sound.table.motion).toBe(0.6);
    expect(made[0]?.octaves).toBe(true);
    expect(made[2]?.sound.recipe.source).toBe('own');
    expect(made[2]?.sound.recipe.params.cutoff).toBe(1);
  });

  it('makes hits at the named pitch within the ranges', () => {
    const made = make([
      { hits: 'hat', count: 4, params: { decay: [0.1, 0.3] }, key: 'C', octave: 5 },
    ]).made as MadeHit[];
    expect(made).toHaveLength(4);
    for (const { shot } of made) {
      expect(shot.midi).toBe(60);
      expect(shot.decay).toBeGreaterThanOrEqual(0.1);
      expect(shot.decay).toBeLessThanOrEqual(0.3);
    }
    expect((make([{ hits: 'kit' }]).made as MadeHit[]).map((m) => m.shot.kind)).toHaveLength(8);
  });

  it('gives hits the set key only where they are pitched', () => {
    const kit = make([{ hits: 'kit' }], { key: 'A', octave: 2 }).made as MadeHit[];
    const midi = Object.fromEntries(kit.map(({ shot }) => [shot.kind, shot.midi]));
    expect(midi).toMatchObject({ kick: 33, tom: 45, perc: 57, zap: 33 });
    for (const kind of ['hat', 'clap', 'snare', 'noise']) expect(midi[kind]).not.toBe(33);
  });

  it('takes the pitch an entry names', () => {
    const made = make([
      { hits: 'kick', key: 'F' },
      { hits: 'kick', key: 'F', octave: 3 },
    ]).made as MadeHit[];
    expect(made.map((m) => m.shot.midi)).toEqual([29, 41]);
  });

  it('starts own waves neutral unless a style or preset is named', () => {
    const formula = 'sin(2pi*x)';
    const [plain, styled] = waves(make([{ formula }, { formula, style: 'acid' }]));
    expect(plain?.sound.recipe.params).toEqual(makeRecipe().params);
    expect(plain?.sound.style).toBe('acid');
    expect(styled?.sound.recipe.params).not.toEqual(makeRecipe().params);
  });

  it('takes loaded waves by the place of the entry', () => {
    const result = parseSet({ sounds: [{ wave: 'a.wav' }] });
    if (!result.ok) throw new Error('invalid');
    const own = encodeCycles([
      Float64Array.from({ length: CYCLE_POINTS }, (_, i) =>
        Math.sin((2 * Math.PI * i) / CYCLE_POINTS),
      ),
    ])!;
    const made = makeSet(result.set, new Map([['sounds[0]', [own]]])).made as MadeWave[];
    expect(made.map((m) => m.sound.recipe.own)).toEqual([own]);
  });

  it('notes waves that were not loaded', () => {
    expect(make([{ wave: 'missing.wav' }]).notes).toHaveLength(1);
  });

  it('makes 200 wild sounds quickly', () => {
    const started = process.cpuUsage();
    expect(make([{ count: 200, amount: 'wild', distinct: 0 }]).made).toHaveLength(200);
    const { user, system } = process.cpuUsage(started);
    expect((user + system) / 1000).toBeLessThan(5000);
  });
});
