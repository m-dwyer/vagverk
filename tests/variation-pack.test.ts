import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { PackFormat } from '../src/export/pack.ts';
import { exportPack } from '../src/export/pack.ts';
import { stackStem } from '../src/export/stack.ts';
import { DEFAULT_TABLE_OPTIONS, tableStem } from '../src/export/table.ts';
import type { ExportFormat } from '../src/export/targets.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot } from '../src/model/shot.ts';
import { makeStack, NO_STACK } from '../src/model/stack.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';
import { parsePresets, serialisePresets } from '../src/state/presets.ts';
import type { Doc } from '../src/state/studio.ts';
import { variationPack } from '../src/state/variation-pack.ts';

const custom: ExportFormat = {
  sampleRate: 44100,
  format: 'pcm24',
  channels: 1,
  level: 'peak',
  loopChunk: false,
};
const formats: PackFormat[] = [
  { kind: 'devices', targets: ['digitakt2'] },
  { kind: 'devices', targets: ['tonverk'] },
  { kind: 'devices', targets: ['digitakt2', 'tonverk'] },
  { kind: 'custom', format: custom },
];

const single: Doc = {
  recipe: makeRecipe({ source: 'saw' }),
  style: 'acid',
  presetName: null,
  locks: [],
  // Settings left over from another kind, which a single wave does not use.
  table: makeTable({ waves: 4 }),
  stack: makeStack({ voices: 3, seconds: 1 }),
  shot: makeShot({ kind: 'kick' }),
};
const wavetable: Doc = { ...single, table: makeTable({ motion: 1, waves: 4 }) };
const loop: Doc = { ...single, stack: makeStack({ ...single.stack, thick: 0.5 }) };

const picks = [0.3, 0.6].map((cutoff, i) => ({
  id: i + 1,
  recipe: makeRecipe({ source: 'pulse', params: { cutoff } }),
  style: 'acid' as const,
}));

function outputs(format: PackFormat) {
  if (format.kind === 'custom') {
    return [{ target: 'custom' as const, prefix: '', channels: 1, bits: 24 }];
  }
  return format.targets.map((target) => ({
    target,
    prefix: target === 'tonverk' ? 'Tonverk/' : 'Digitakt II/',
    channels: 1,
    bits: target === 'tonverk' ? 32 : 16,
  }));
}

/** Channels and bit depth, from the fmt chunk. */
const shape = (wav: Uint8Array) => [wav[22], wav[34]];

const wavNames = (files: Record<string, Uint8Array>) =>
  Object.keys(files)
    .filter((name) => name.endsWith('.wav'))
    .sort();

describe('a pack of variations', () => {
  it('holds single waves as before', () => {
    const { items, presets } = variationPack(single, 'start', picks, 0);
    expect(items).toEqual(picks.map(({ recipe }) => ({ recipe })));
    for (const preset of presets) {
      expect(preset.table).toBe(NO_TABLE);
      expect(preset.stack).toBe(NO_STACK);
    }
    for (const format of formats) {
      const before = picks.map(({ recipe }) => ({ recipe }));
      const a = exportPack(items, format, 'x', '');
      const b = exportPack(before, format, 'x', '');
      expect(a.name).toBe(b.name);
      expect(unzipSync(a.bytes)).toEqual(unzipSync(b.bytes));
    }
  });

  it('holds wavetables for each target', () => {
    const { items, presets } = variationPack(wavetable, 'start', picks, 0);
    for (const format of formats) {
      const files = unzipSync(exportPack(items, format, 'x', serialisePresets(presets)).bytes);
      const expected = outputs(format).flatMap((output) =>
        items.map((item) => ({
          ...output,
          name: `${output.prefix}${tableStem(item.sound!, output.target, DEFAULT_TABLE_OPTIONS)}.wav`,
        })),
      );
      expect(wavNames(files)).toEqual(expected.map(({ name }) => name).sort());
      for (const { name, channels, bits } of expected) {
        expect(shape(files[name]!), name).toEqual([channels, bits]);
      }
    }
  });

  it('holds loops for each target', () => {
    const { items, presets } = variationPack(loop, 'start', picks, 0);
    for (const format of formats) {
      const files = unzipSync(exportPack(items, format, 'x', serialisePresets(presets)).bytes);
      const expected = outputs(format).flatMap((output) =>
        items.map((item) => ({
          ...output,
          // Device files of a loop are stereo.
          channels: output.target === 'custom' ? 1 : 2,
          name: `${output.prefix}${stackStem(item.sound!)}.wav`,
        })),
      );
      expect(wavNames(files)).toEqual(expected.map(({ name }) => name).sort());
      for (const { name, channels, bits } of expected) {
        expect(shape(files[name]!), name).toEqual([channels, bits]);
      }
    }
  });

  it('puts the variations at the end while the end sound is edited', () => {
    const { items } = variationPack(wavetable, 'end', picks, 0);
    for (const [i, item] of items.entries()) {
      expect(item.sound!.recipe).toBe(wavetable.recipe);
      expect(item.sound!.table.end).toBe(picks[i]!.recipe);
    }
  });

  it('keeps the same table and stack in the presets', () => {
    for (const doc of [wavetable, loop]) {
      const { items, presets } = variationPack(doc, 'end', picks, 0);
      const files = unzipSync(exportPack(items, formats[0]!, 'x', serialisePresets(presets)).bytes);
      const read = parsePresets(strFromU8(files['vagverk-presets.json']!));
      expect(
        read.map(({ recipe, style, table, stack }) => ({ recipe, style, table, stack })),
      ).toEqual(items.map((item) => item.sound));
    }
  });
});
