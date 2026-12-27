import { describe, expect, it } from 'vitest';
import { makeRecipe } from '../src/model/recipe.ts';
import type { Shot } from '../src/model/shot.ts';
import {
  FACTORY_SHOTS,
  hashShot,
  makeShot,
  parseShot,
  randomShot,
  SHOT_KINDS,
  SHOT_PARAMS,
  SHOT_RANGES,
  shotKit,
} from '../src/model/shot.ts';

function expectInRange(shot: Shot): void {
  const ranges = SHOT_RANGES[shot.kind];
  for (const id of [...SHOT_PARAMS, 'midi'] as const) {
    expect(shot[id], `${shot.kind} ${id}`).toBeGreaterThanOrEqual(ranges[id][0]);
    expect(shot[id], `${shot.kind} ${id}`).toBeLessThanOrEqual(ranges[id][1]);
  }
}

describe('makeShot and parseShot', () => {
  it('repairs every field', () => {
    const broken = {
      version: 1,
      seed: Number.NaN,
      kind: 'bell',
      midi: 999,
      body: 'brass',
      sweep: -1,
      snap: 2,
      decay: Number.NaN,
      tone: 'x',
      noise: -1,
      drive: 2,
      crush: Number.POSITIVE_INFINITY,
    } as unknown as Partial<Shot>;
    const defaults = makeShot();
    expect(makeShot(broken)).toEqual({
      ...defaults,
      midi: 84,
      sweep: 0,
      snap: 1,
      noise: 0,
      drive: 1,
    });
    expect(makeShot({ midi: 1 }).midi).toBe(24);
    expect(makeShot({ midi: 40.4 }).midi).toBe(40);
  });

  it('parses what it makes and refuses the rest', () => {
    const shot = makeShot({ kind: 'zap', body: 'sound', seed: 9 });
    expect(parseShot(JSON.parse(JSON.stringify(shot)))).toEqual(shot);
    expect(parseShot({ ...shot, decay: 7 })?.decay).toBe(1);
    for (const bad of [
      null,
      3,
      { ...shot, version: 2 },
      { ...shot, kind: 'bell' },
      { ...shot, seed: 'a' },
      { ...shot, midi: Number.NaN },
    ]) {
      expect(parseShot(bad)).toBeNull();
    }
  });
});

describe('hashShot', () => {
  const shot = makeShot();
  const recipe = makeRecipe({ midi: 36 });
  const other = makeRecipe({ midi: 36, source: 'pulse' });

  it('depends on every field', () => {
    const changes: Partial<Shot>[] = [
      { seed: 2 },
      { kind: 'tom' },
      { midi: 32 },
      { body: 'sound' },
      ...SHOT_PARAMS.map((id) => ({ [id]: shot[id] + 0.01 })),
    ];
    for (const change of changes) {
      expect(hashShot({ ...shot, ...change }), JSON.stringify(change)).not.toBe(hashShot(shot));
    }
  });

  it('includes the recipe only for the sound body', () => {
    expect(hashShot(shot, recipe)).toBe(hashShot(shot, other));
    const sound = makeShot({ body: 'sound' });
    expect(hashShot(sound, recipe)).not.toBe(hashShot(sound, other));
  });
});

describe('randomShot and shotKit', () => {
  it('is deterministic, stays in range and keeps the kind', () => {
    for (const kind of SHOT_KINDS) {
      for (const amount of ['nudge', 'mutate', 'wild'] as const) {
        for (let seed = 0; seed < 20; seed++) {
          const base = makeShot({ kind, sweep: 1, decay: 1, midi: 84 });
          const next = randomShot(base, seed, amount);
          expect(next).toEqual(randomShot(base, seed, amount));
          expect(next.kind).toBe(kind);
          expectInRange(next);
        }
      }
    }
  });

  it('makes one of each kind', () => {
    const kit = shotKit(5, makeShot({ body: 'sound' }));
    expect(kit.map((shot) => shot.kind)).toEqual([...SHOT_KINDS]);
    expect(kit.every((shot) => shot.body === 'sound')).toBe(true);
    kit.forEach(expectInRange);
    expect(kit).toEqual(shotKit(5, makeShot({ body: 'sound' })));
  });

  it('has two factory hits of each kind, in range, with unique names', () => {
    for (const kind of SHOT_KINDS) {
      expect(FACTORY_SHOTS.filter(({ shot }) => shot.kind === kind)).toHaveLength(2);
    }
    expect(new Set(FACTORY_SHOTS.map(({ name }) => name)).size).toBe(FACTORY_SHOTS.length);
    for (const { shot } of FACTORY_SHOTS) expectInRange(shot);
  });
});
