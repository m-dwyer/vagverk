import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hashRecipe, makeRecipe, parseRecipe } from '../src/model/recipe.ts';
import type { Stack } from '../src/model/stack.ts';
import { isStacked, makeStack, NO_STACK, parseStack } from '../src/model/stack.ts';
import { hashSound, makeTable, NO_TABLE } from '../src/model/table.ts';

const entries = JSON.parse(
  readFileSync(new URL('./fixtures/step1.json', import.meta.url), 'utf8'),
) as { recipe: unknown; stem: string }[];

describe('makeStack and parseStack', () => {
  it('clamps and repairs', () => {
    expect(makeStack()).toEqual(NO_STACK);
    expect(makeStack({ thick: 3, voices: 40 })).toMatchObject({ thick: 1, voices: 9 });
    expect(makeStack({ voices: 2.6 }).voices).toBe(3);
    const bad = { thick: 'x', chord: 'dim', voices: Number.NaN, seconds: 3, sweeps: 5 };
    expect(parseStack(bad)).toEqual(NO_STACK);
    for (const value of [null, 3, 'stack', undefined]) expect(parseStack(value)).toEqual(NO_STACK);
  });

  it('keeps a valid stack through JSON', () => {
    const stack = makeStack({ thick: 0.5, chord: 'min9', voices: 3, seconds: 8, sweeps: 4 });
    expect(parseStack(JSON.parse(JSON.stringify(stack)))).toEqual(stack);
  });

  it('is stacked when thick or with a chord', () => {
    expect(isStacked(NO_STACK)).toBe(false);
    expect(isStacked(makeStack({ detune: 1 }))).toBe(false);
    expect(isStacked(makeStack({ thick: 0.1 }))).toBe(true);
    expect(isStacked(makeStack({ chord: 'fifth' }))).toBe(true);
  });
});

describe('hashSound with a stack', () => {
  const recipe = makeRecipe();
  const hashOf = (stack: Partial<Stack>, motion = 0) =>
    hashSound({ recipe, style: 'acid', table: makeTable({ motion }), stack: makeStack(stack) });

  it('leaves unstacked names as they were', () => {
    for (const entry of entries) {
      const old = parseRecipe(entry.recipe)!;
      const sound = { recipe: old, style: 'acid', table: NO_TABLE } as const;
      for (const stack of [undefined, NO_STACK, makeStack({ detune: 1, seconds: 8 })]) {
        const hash = hashSound({ ...sound, stack });
        expect(hash).toBe(hashRecipe(old));
        expect(entry.stem.endsWith(hash), entry.stem).toBe(true);
      }
    }
  });

  for (const motion of [0, 0.5]) {
    it(`changes with every field at motion ${motion}`, () => {
      const base = hashOf({ thick: 0.5 }, motion);
      expect(base).not.toBe(hashOf({}, motion));
      const changes: Partial<Stack>[] = [
        { thick: 0.6 },
        { chord: 'minor' },
        { voices: 3 },
        { detune: 0.5 },
        { width: 0.5 },
        { wander: 0.5 },
        { seconds: 4 },
        { sweeps: 2 },
      ];
      for (const change of changes) {
        expect(hashOf({ thick: 0.5, ...change }, motion), Object.keys(change)[0]).not.toBe(base);
      }
    });
  }
});
