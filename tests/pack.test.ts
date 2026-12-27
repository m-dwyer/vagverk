import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fileStem } from '../src/export/naming.ts';
import type { PackFormat } from '../src/export/pack.ts';
import { exportPack } from '../src/export/pack.ts';
import { exportShot, shotSetup, shotStem } from '../src/export/shot.ts';
import { stackStem } from '../src/export/stack.ts';
import { DEFAULT_TABLE_OPTIONS, tableStem } from '../src/export/table.ts';
import { DEFAULT_CUSTOM } from '../src/export/targets.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot } from '../src/model/shot.ts';
import { makeStack, NO_STACK } from '../src/model/stack.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';
import type { UserPreset } from '../src/state/presets.ts';
import { parsePresets, serialisePresets } from '../src/state/presets.ts';

const recipes = [36, 43, 48].map((midi) => makeRecipe({ midi }));
const items = recipes.map((recipe) => ({ recipe }));
const stems = recipes.map(fileStem);
const devices: PackFormat = { kind: 'devices', targets: ['digitakt2', 'tonverk'] };

const presets: UserPreset[] = recipes.map((recipe, i) => ({
  id: `${i}`,
  name: `Sound ${i}`,
  tags: [],
  favourite: false,
  createdAt: 0,
  style: 'acid',
  recipe,
  locks: [],
  table: NO_TABLE,
  stack: NO_STACK,
  shot: null,
}));

describe('exportPack', () => {
  it('packs every recipe for both devices', () => {
    const file = exportPack(items, devices, 'Test', serialisePresets(presets));
    expect(file.name).toBe('vagverk-pack_test_3.zip');
    const files = unzipSync(file.bytes);
    const wavs = ['Digitakt II', 'Tonverk'].flatMap((folder) =>
      stems.map((stem) => `${folder}/${stem}.wav`),
    );
    expect(Object.keys(files).sort()).toEqual(
      [...wavs, 'vagverk-presets.json', 'README.txt'].sort(),
    );
    expect(parsePresets(strFromU8(files['vagverk-presets.json']!))).toEqual(presets);
  });

  it('numbers a repeated stem', () => {
    const file = exportPack([items[0]!, items[0]!], devices, 'x', '');
    const names = Object.keys(unzipSync(file.bytes));
    expect(names).toContain(`Tonverk/${stems[0]}.wav`);
    expect(names).toContain(`Tonverk/${stems[0]}-2.wav`);
  });

  it('puts custom WAVs at the top level', () => {
    const file = exportPack(items, { kind: 'custom', format: DEFAULT_CUSTOM }, '', '');
    expect(file.name).toBe('vagverk-pack_sounds_3.zip');
    expect(Object.keys(unzipSync(file.bytes)).sort()).toEqual(
      [...stems.map((stem) => `${stem}.wav`), 'vagverk-presets.json', 'README.txt'].sort(),
    );
  });

  it('writes a sound that is not moving as before', () => {
    const still = items.map(({ recipe }) => ({
      recipe,
      sound: { recipe, style: 'acid' as const, table: NO_TABLE },
    }));
    const a = exportPack(still, devices, 'x', '');
    const b = exportPack(items, devices, 'x', '');
    expect(a.name).toBe(b.name);
    // Zip entries carry the time they were written, so compare the contents.
    expect(unzipSync(a.bytes)).toEqual(unzipSync(b.bytes));
  });

  it('writes a moving sound as a table per target', () => {
    const recipe = recipes[0]!;
    const sound = { recipe, style: 'acid' as const, table: makeTable({ motion: 1, waves: 4 }) };
    const file = exportPack([{ recipe, sound }], devices, 'x', '');
    expect(Object.keys(unzipSync(file.bytes))).toEqual(
      expect.arrayContaining([
        `Digitakt II/${tableStem(sound, 'digitakt2', DEFAULT_TABLE_OPTIONS)}.wav`,
        `Tonverk/${tableStem(sound, 'tonverk', DEFAULT_TABLE_OPTIONS)}.wav`,
      ]),
    );
  });

  it('writes a stacked sound as a stereo loop per target, even when moving', () => {
    const recipe = recipes[0]!;
    const sound = {
      recipe,
      style: 'acid' as const,
      table: makeTable({ motion: 1, waves: 4 }),
      stack: makeStack({ thick: 0.5, voices: 3, seconds: 1 }),
    };
    const files = unzipSync(exportPack([{ recipe, sound }], devices, 'x', '').bytes);
    for (const folder of ['Digitakt II', 'Tonverk']) {
      const wav = files[`${folder}/${stackStem(sound)}.wav`]!;
      // The channel count in the fmt chunk.
      expect(wav[22], folder).toBe(2);
    }
    expect(strFromU8(files['README.txt']!)).toContain('Tonverk, loops');
  });

  it('writes a hit mono per target, with its own stem and steps', () => {
    const recipe = recipes[0]!;
    const shot = makeShot({ kind: 'hat' });
    const files = unzipSync(exportPack([{ recipe, shot }], devices, 'x', '').bytes);
    for (const [folder, target] of [
      ['Digitakt II', 'digitakt2'],
      ['Tonverk', 'tonverk'],
    ] as const) {
      expect(files[`${folder}/${shotStem(shot, recipe)}.wav`], folder).toEqual(
        exportShot(shot, recipe, target, DEFAULT_CUSTOM).bytes,
      );
    }
    const readme = strFromU8(files['README.txt']!);
    expect(readme).toContain('Tonverk, hits');
    expect(readme).toContain(shotSetup('digitakt2')[2]);
    expect(readme).not.toContain('FORWARD LOOP');
  });

  it('cleans the label', () => {
    const file = exportPack(items.slice(0, 1), devices, 'Acid / C♯3', '');
    expect(file.name).toBe('vagverk-pack_acid-c-3_1.zip');
  });
});
