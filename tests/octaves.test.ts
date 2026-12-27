import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportOctaves, octaveStem, octaveSummary } from '../src/export/octaves.ts';
import { centsBetween, midiToHz } from '../src/model/pitch.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeStack } from '../src/model/stack.ts';
import type { Sound } from '../src/model/table.ts';
import { NO_TABLE } from '../src/model/table.ts';

const OPCODES = [
  'loop_mode',
  'sample',
  'pitch_keycenter',
  'lokey',
  'hikey',
  'loop_start',
  'loop_end',
];

function parseSfz(text: string) {
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [header, ...pairs] = line.split(' ');
      const opcodes = Object.fromEntries(pairs.map((pair) => pair.split('=') as [string, string]));
      return { header, opcodes };
    });
}

function frames(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(40, true) / view.getUint16(32, true);
}

function sound(midi: number, stacked = false): Sound {
  return {
    recipe: makeRecipe({ midi }),
    style: 'acid',
    table: NO_TABLE,
    ...(stacked ? { stack: makeStack({ thick: 0.5, voices: 3, seconds: 1 }) } : {}),
  };
}

describe('exportOctaves', () => {
  it('summarises the set', () => {
    expect(octaveSummary(sound(36))).toBe('7 octaves · 48 kHz · 32-bit float');
    expect(octaveSummary(sound(37, true))).toBe('6 octaves · 48 kHz · 32-bit float · stereo');
  });

  it.each([
    ['C', 36, false, 7],
    ['C sharp', 37, false, 6],
    ['B', 47, false, 6],
    ['stacked C', 48, true, 7],
  ] as const)('writes an in-tune set for %s', (_, midi, stacked, count) => {
    const file = exportOctaves(sound(midi, stacked));
    const stem = octaveStem(sound(midi, stacked));
    expect(file.name).toBe(`${stem}.zip`);
    expect(stem).toMatch(/^[A-G]s?_saw-pure_oct_[0-9A-F]{4}$/);
    const files = unzipSync(file.bytes);
    const names = Object.keys(files);
    expect(names).toHaveLength(count + 2);
    for (const name of names) expect(name).not.toMatch(/[=<>]|\/\/|\/\*/);

    const text = strFromU8(files[`${stem}/${stem}.sfz`]!);
    expect(text).toMatch(/^[\x20-\x7e\n]*$/);
    expect(text).not.toMatch(/\/\/|\/\*/);
    const [group, ...regions] = parseSfz(text);
    expect(group).toEqual({ header: '<group>', opcodes: { loop_mode: 'loop_sustain' } });
    expect(regions).toHaveLength(count);

    let next = 0;
    for (const { header, opcodes } of regions) {
      expect(header).toBe('<region>');
      for (const opcode of Object.keys(opcodes)) expect(OPCODES).toContain(opcode);
      const root = Number(opcodes.pitch_keycenter);
      expect(root % 12).toBe(midi % 12);
      expect(Number(opcodes.lokey)).toBe(next);
      next = Number(opcodes.hikey) + 1;
      expect(opcodes.sample).toBe(`${stem}_m${root}.wav`);
      const wav = files[`${stem}/${opcodes.sample}`]!;
      const length = frames(wav);
      expect(opcodes.loop_start).toBe('0');
      expect(Number(opcodes.loop_end)).toBe(length - 1);
      expect(wav[22]).toBe(stacked ? 2 : 1);
      const target = midiToHz(root);
      const hz = (Math.round((length * target) / 48000) * 48000) / length;
      expect(Math.abs(centsBetween(hz, target)), `${root}`).toBeLessThanOrEqual(0.5);
    }
    expect(next).toBe(128);
  });
});
