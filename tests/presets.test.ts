import { describe, expect, it } from 'vitest';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot } from '../src/model/shot.ts';
import { makeStack, NO_STACK } from '../src/model/stack.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';
import type { UserPreset } from '../src/state/presets.ts';
import {
  loadPresets,
  mergePresets,
  PRESETS_KEY,
  parsePresets,
  parseTags,
  savePresets,
  serialisePresets,
} from '../src/state/presets.ts';

function preset(id: string, name = `Preset ${id}`): UserPreset {
  return {
    id,
    name,
    tags: ['dark'],
    favourite: false,
    createdAt: 1000,
    style: 'acid',
    recipe: makeRecipe({ source: 'pulse', params: { drive: 0.3 } }),
    locks: [],
    table: NO_TABLE,
    stack: NO_STACK,
    shot: null,
  };
}

describe('presets', () => {
  it('round trips a table and reads a missing one as still', () => {
    const moving = { ...preset('a'), table: makeTable({ motion: 0.5, waves: 16 }) };
    expect(parsePresets(serialisePresets([moving]))).toEqual([moving]);
    const { table: _, ...old } = preset('b');
    const json = JSON.stringify({ app: 'vagverk', version: 1, presets: [old] });
    expect(parsePresets(json)[0]?.table).toEqual(NO_TABLE);
  });

  it('round trips a stack and reads a missing one as none', () => {
    const stacked = { ...preset('a'), stack: makeStack({ thick: 0.5, chord: 'min7', seconds: 4 }) };
    expect(parsePresets(serialisePresets([stacked]))).toEqual([stacked]);
    const { stack: _, ...old } = preset('b');
    const json = JSON.stringify({ app: 'vagverk', version: 1, presets: [old] });
    expect(parsePresets(json)[0]?.stack).toEqual(NO_STACK);
  });

  it('round trips a hit and reads a missing one as none', () => {
    const hit = { ...preset('a'), shot: makeShot({ kind: 'snare', midi: 50 }) };
    expect(parsePresets(serialisePresets([hit]))).toEqual([hit]);
    const { shot: _, ...old } = preset('b');
    const json = JSON.stringify({ app: 'vagverk', version: 1, presets: [old] });
    expect(parsePresets(json)[0]?.shot).toBeNull();
  });

  it('round trips through serialise and parse', () => {
    const presets = [preset('a'), preset('b')];
    expect(parsePresets(serialisePresets(presets))).toEqual(presets);
  });

  it('round trips locks', () => {
    const presets: UserPreset[] = [{ ...preset('a'), locks: ['source', 'pins', 'drive'] }];
    expect(parsePresets(serialisePresets(presets))).toEqual(presets);
  });

  it('reads a preset without locks as unlocked', () => {
    const { locks: _, ...old } = preset('a');
    const json = JSON.stringify({ app: 'vagverk', version: 1, presets: [old] });
    expect(parsePresets(json)[0]?.locks).toEqual([]);
  });

  it('saves and loads through a store', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
    expect(loadPresets(store)).toEqual([]);
    expect(savePresets(store, [preset('a')])).toBe(true);
    expect(data.has(PRESETS_KEY)).toBe(true);
    expect(loadPresets(store)).toEqual([preset('a')]);
  });

  it('returns nothing for bad JSON or wrong shapes', () => {
    for (const json of [
      '{',
      'null',
      '[]',
      '3',
      '{}',
      '{"app":"vagverk","version":1,"presets":{}}',
    ]) {
      expect(parsePresets(json), json).toEqual([]);
    }
  });

  it('skips an invalid entry and keeps the valid ones', () => {
    const json = JSON.stringify({
      app: 'vagverk',
      version: 1,
      presets: [preset('a'), { ...preset('x'), recipe: null }, preset('b')],
    });
    expect(parsePresets(json).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('merges by id with new presets first', () => {
    const merged = mergePresets([preset('a'), preset('b')], [preset('b', 'Renamed'), preset('c')]);
    expect(merged.map((p) => p.id)).toEqual(['c', 'a', 'b']);
    expect(merged[2]?.name).toBe('Renamed');
  });

  it('parses tags', () => {
    expect(parseTags(' Dark, acid,,DARK , ')).toEqual(['dark', 'acid']);
    expect(parseTags('a,b,c,d,e,f,g,h,i,j')).toHaveLength(8);
  });

  it('reports a failed save', () => {
    const store = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(savePresets(store, [preset('a')])).toBe(false);
  });

  it('cuts long names and rejects blank ones', () => {
    const parsed = parsePresets(
      serialisePresets([preset('long', 'n'.repeat(80)), preset('blank', '   ')]),
    );
    expect(parsed.map((p) => p.id)).toEqual(['long']);
    expect(parsed[0]?.name).toHaveLength(60);
  });
});
