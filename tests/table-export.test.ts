import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportSingle, uniqueStem } from '../src/export/pack.ts';
import type { TableOptions } from '../src/export/table.ts';
import {
  DEFAULT_TABLE_OPTIONS,
  exportChain,
  exportTable,
  fitTableOptions,
  tableStem,
  tableSummary,
} from '../src/export/table.ts';
import { DEFAULT_CUSTOM, TARGETS, tableSetup } from '../src/export/targets.ts';
import { makeRecipe, parseRecipe } from '../src/model/recipe.ts';
import type { Sound } from '../src/model/table.ts';
import { makeTable, parseTable } from '../src/model/table.ts';

const sound: Sound = {
  recipe: makeRecipe({ midi: 36 }),
  style: 'acid',
  table: makeTable({ motion: 0.9 }),
};

const small: TableOptions = { waveSize: 512, stepped: false };
const stepped: TableOptions = { waveSize: 2048, stepped: true };

function chunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = new Map<string, Uint8Array>();
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    found.set(id, bytes.subarray(offset + 8, offset + 8 + size));
    offset += 8 + size + (size % 2);
  }
  return found;
}

describe('table names', () => {
  it('follows each target pattern', () => {
    expect(tableStem(sound, 'digitakt2', small)).toMatch(/^C3-m36_saw-[a-z]+_ch64_[0-9A-F]{4}$/);
    for (const target of ['tonverk', 'custom'] as const) {
      expect(tableStem(sound, target, DEFAULT_TABLE_OPTIONS)).toMatch(
        /^saw-[a-z]+_tbl_[0-9A-F]{4}_wt2048$/,
      );
      expect(tableStem(sound, target, small)).toMatch(/^saw-[a-z]+_tbl_[0-9A-F]{4}_wt512$/);
      expect(tableStem(sound, target, stepped)).toMatch(/^saw-[a-z]+_tbl_[0-9A-F]{4}_wt512r$/);
    }
  });

  it('numbers a repeated name before the wave size', () => {
    const seen = new Map<string, number>();
    for (const stem of ['a_tbl_0000_wt2048', 'a_tbl_0000_wt512r', 'a']) {
      expect(uniqueStem(stem, seen)).toBe(stem);
    }
    expect(uniqueStem('a_tbl_0000_wt2048', seen)).toBe('a_tbl_0000-2_wt2048');
    expect(uniqueStem('a_tbl_0000_wt512r', seen)).toBe('a_tbl_0000-2_wt512r');
    expect(uniqueStem('a', seen)).toBe('a-2');
  });

  it('limits stepped tables to 512 samples', () => {
    expect(fitTableOptions(stepped)).toEqual({ waveSize: 512, stepped: true });
    expect(fitTableOptions({ waveSize: 64, stepped: true }).waveSize).toBe(64);
  });

  it('summarises and gives setup steps', () => {
    expect(tableSummary(sound, 'digitakt2', DEFAULT_TABLE_OPTIONS, TARGETS.digitakt2.format)).toBe(
      '64 waves × 734 samples · 48 kHz · 16-bit',
    );
    expect(tableSummary(sound, 'tonverk', DEFAULT_TABLE_OPTIONS, TARGETS.tonverk.format)).toBe(
      '64 waves × 2048 samples · 48 kHz · 32-bit float',
    );
    expect(tableSetup('digitakt2', 16)).toContain(
      'Set GRID to 16, LEN to 1 and PLAY to FORWARD LOOP.',
    );
  });
});

describe('exportTable', () => {
  it('writes a Digitakt II table of in-tune slices', () => {
    const file = exportTable(sound, 'digitakt2', DEFAULT_TABLE_OPTIONS, DEFAULT_CUSTOM);
    const wav = chunks(file.bytes);
    expect([...wav.keys()]).toEqual(['fmt ', 'data']);
    expect(wav.get('data')!.length).toBe(64 * 734 * 2);
  });

  it('writes a Tonverk table with the chosen wave size', () => {
    for (const options of [DEFAULT_TABLE_OPTIONS, small]) {
      const file = exportTable(sound, 'tonverk', options, DEFAULT_CUSTOM);
      const wav = chunks(file.bytes);
      expect([...wav.keys()]).toEqual(['fmt ', 'data']);
      expect(wav.get('data')!.length).toBe(64 * options.waveSize * 4);
    }
  });

  it('scales a Tonverk table to peak', () => {
    const file = exportTable(sound, 'tonverk', small, DEFAULT_CUSTOM);
    const data = chunks(file.bytes).get('data')!;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let peak = 0;
    for (let i = 0; i < data.length; i += 4) {
      peak = Math.max(peak, Math.abs(view.getFloat32(i, true)));
    }
    expect(Math.abs(peak - 10 ** (-0.3 / 20))).toBeLessThan(1e-4);
  });

  it('never writes a loop chunk for custom files', () => {
    const file = exportTable(sound, 'custom', small, { ...DEFAULT_CUSTOM, loopChunk: true });
    expect([...chunks(file.bytes).keys()]).toEqual(['fmt ', 'data']);
  });

  it('zips both devices with the sound', () => {
    const file = exportTable(sound, 'both', DEFAULT_TABLE_OPTIONS, DEFAULT_CUSTOM);
    const digitakt = tableStem(sound, 'digitakt2', DEFAULT_TABLE_OPTIONS);
    const tonverk = tableStem(sound, 'tonverk', DEFAULT_TABLE_OPTIONS);
    expect(file.name).toBe(`vagverk_${digitakt}.zip`);
    const files = unzipSync(file.bytes);
    expect(Object.keys(files).sort()).toEqual(
      [`Digitakt II/${digitakt}.wav`, `Tonverk/${tonverk}.wav`, 'sound.json', 'README.txt'].sort(),
    );
    const saved = JSON.parse(strFromU8(files['sound.json']!));
    expect(parseRecipe(saved.recipe)).toEqual(sound.recipe);
    expect(parseTable(saved.table)).toEqual(sound.table);
  });
});

describe('exportChain', () => {
  const recipes = Array.from({ length: 70 }, (_, i) =>
    makeRecipe({ midi: 36 + (i % 5), params: { drive: i / 100 } }),
  );
  const slice = 734 * 2;
  const chain = (count: number) =>
    exportChain(recipes.slice(0, count), 'digitakt2', DEFAULT_TABLE_OPTIONS, DEFAULT_CUSTOM);

  it('pads to the next chain length with slices equal to single renders', () => {
    const file = chain(5);
    expect(file.name).toMatch(/^C3-m36_mix_ch8_[0-9A-F]{4}\.wav$/);
    const data = chunks(file.bytes).get('data')!;
    expect(data.length).toBe(8 * slice);
    for (let i = 0; i < 8; i++) {
      const single = makeRecipe({ ...recipes[i % 5]!, midi: 36 });
      const expected = chunks(exportSingle(single, TARGETS.digitakt2.format).bytes).get('data');
      expect(data.subarray(i * slice, (i + 1) * slice), `slice ${i}`).toEqual(expected);
    }
  });

  it('cuts to 64', () => {
    const file = chain(70);
    expect(file.name).toContain('_ch64_');
    expect(chunks(file.bytes).get('data')!.length).toBe(64 * slice);
  });

  it('names a Tonverk chain without a key', () => {
    const file = exportChain(recipes.slice(0, 2), 'tonverk', small, DEFAULT_CUSTOM);
    expect(file.name).toMatch(/^mix_tbl_[0-9A-F]{4}_wt512\.wav$/);
  });
});
