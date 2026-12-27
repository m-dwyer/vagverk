import { describe, expect, it } from 'vitest';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeStack, NO_STACK } from '../src/model/stack.ts';
import { FACTORY_PRESETS } from '../src/model/styles.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';
import * as history from '../src/state/history.ts';
import { keepStacked, kindOf, remember, withKind } from '../src/state/kind.ts';

const end = makeRecipe({ source: 'fm' });
const single = {
  recipe: makeRecipe(),
  table: makeTable({ end, waves: 16, path: 'return' }),
  stack: makeStack({ voices: 5, seconds: 4 }),
};
const moving = { ...single, table: { ...single.table, motion: 0.8 } };
const looped = { ...moving, stack: makeStack({ ...single.stack, thick: 0.7, chord: 'min7' }) };

describe('kind', () => {
  it('follows from the sound', () => {
    expect(kindOf(NO_TABLE, NO_STACK)).toBe('single');
    expect(kindOf(moving.table, NO_STACK)).toBe('wavetable');
    expect(kindOf(NO_TABLE, makeStack({ chord: 'fifth' }))).toBe('loop');
    expect(kindOf(moving.table, makeStack({ thick: 0.1 }))).toBe('loop');
  });

  it('switches and comes back with the recipe, end and settings', () => {
    for (const from of [single, moving, looped]) {
      for (const to of ['single', 'wavetable', 'loop'] as const) {
        const kind = kindOf(from.table, from.stack);
        const away = withKind(from, to, {});
        expect(kindOf(away.table, away.stack)).toBe(to);
        expect(away.recipe).toBe(from.recipe);
        expect(away.table.end).toBe(from.table.end);
        const back = withKind(away, kind, remember(from, {}));
        expect(back.recipe).toBe(from.recipe);
        expect(back.stack).toEqual(from.stack);
        expect(back.table).toEqual(from.table);
      }
    }
  });

  it('brings a loop its motion back after a single wave, but not over a wavetable', () => {
    const last = remember(looped, {});
    const again = withKind(withKind(looped, 'single', {}), 'loop', last);
    expect(again.table.motion).toBe(0.8);
    expect(again.stack).toEqual(looped.stack);
    const wavetable = { ...single, table: { ...single.table, motion: 0.3 } };
    expect(withKind(wavetable, 'loop', last).table.motion).toBe(0.3);
  });

  it('starts a kind from its defaults', () => {
    expect(withKind(single, 'wavetable', {}).table.motion).toBe(0.5);
    const loop = withKind(single, 'loop', {});
    expect(loop.stack).toMatchObject({ thick: 0.4, chord: 'none' });
    expect(loop.table.motion).toBe(0);
  });

  it('makes no step when nothing changes', () => {
    const start = history.createHistory(looped);
    const last = { loop: { motion: 0, thick: 0.2, chord: 'none' } } as const;
    expect(history.commit(start, withKind(looped, 'loop', last))).toBe(start);
  });

  it('brings Thick up when the chord goes and there is no Thick', () => {
    const chord = makeStack({ chord: 'major' });
    expect(keepStacked(chord, { chord: 'none' })).toEqual({ chord: 'none', thick: 0.4 });
    const thick = makeStack({ chord: 'major', thick: 0.2 });
    expect(keepStacked(thick, { chord: 'none' })).toEqual({ chord: 'none' });
    expect(keepStacked(chord, { seconds: 8 })).toEqual({ seconds: 8 });
  });

  it('gives each factory preset the kind its contents imply', () => {
    for (const { name, table, stack } of FACTORY_PRESETS) {
      const loop = stack.thick > 0 || stack.chord !== 'none';
      const expected = loop ? 'loop' : table.motion > 0 ? 'wavetable' : 'single';
      expect(kindOf(table, stack), name).toBe(expected);
    }
    const named = (wanted: string) => {
      const preset = FACTORY_PRESETS.find((p) => p.name === wanted)!;
      return kindOf(preset.table, preset.stack);
    };
    expect(['Silver Box', 'Acid Sweep', 'Hoover'].map(named)).toEqual([
      'single',
      'wavetable',
      'loop',
    ]);
  });
});
