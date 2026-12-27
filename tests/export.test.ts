import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fileStem, shapeWord } from '../src/export/naming.ts';
import { exportBoth, exportSingle } from '../src/export/pack.ts';
import { DEFAULT_CUSTOM, formatSummary, TARGETS } from '../src/export/targets.ts';
import type { SampleFormat } from '../src/export/wav.ts';
import { encodeWav } from '../src/export/wav.ts';
import { makeRecipe, parseRecipe, SOURCE_KINDS } from '../src/model/recipe.ts';

function parseWav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  const chunks = new Map<string, { offset: number; size: number }>();
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const size = view.getUint32(offset + 4, true);
    chunks.set(text(offset), { offset: offset + 8, size });
    offset += 8 + size + (size % 2);
  }
  const fmt = chunks.get('fmt ')!;
  const data = chunks.get('data')!;
  const smpl = chunks.get('smpl');
  return {
    view,
    riff: text(0),
    wave: text(8),
    riffSize: view.getUint32(4, true),
    fmtSize: fmt.size,
    tag: view.getUint16(fmt.offset, true),
    channels: view.getUint16(fmt.offset + 2, true),
    sampleRate: view.getUint32(fmt.offset + 4, true),
    byteRate: view.getUint32(fmt.offset + 8, true),
    blockAlign: view.getUint16(fmt.offset + 12, true),
    bits: view.getUint16(fmt.offset + 14, true),
    dataOffset: data.offset,
    dataSize: data.size,
    smpl: smpl && {
      unityNote: view.getUint32(smpl.offset + 12, true),
      loops: view.getUint32(smpl.offset + 28, true),
      start: view.getUint32(smpl.offset + 44, true),
      end: view.getUint32(smpl.offset + 48, true),
    },
  };
}

const FORMATS: [SampleFormat, number, number][] = [
  ['pcm16', 1, 16],
  ['pcm24', 1, 24],
  ['float32', 3, 32],
];

describe('encodeWav', () => {
  it.each(FORMATS)('writes a %s header in mono and stereo', (format, tag, bits) => {
    for (const channels of [1, 2] as const) {
      const bytes = encodeWav(new Float64Array(4), { sampleRate: 48000, format, channels });
      const wav = parseWav(bytes);
      const blockAlign = (bits / 8) * channels;
      expect(wav).toMatchObject({
        riff: 'RIFF',
        wave: 'WAVE',
        fmtSize: 16,
        tag,
        channels,
        sampleRate: 48000,
        byteRate: 48000 * blockAlign,
        blockAlign,
        bits,
        dataSize: 4 * blockAlign,
      });
      expect(wav.riffSize).toBe(bytes.length - 8);
    }
  });

  it('pads an odd data size', () => {
    const bytes = encodeWav(new Float64Array(3), {
      sampleRate: 48000,
      format: 'pcm24',
      channels: 1,
    });
    const wav = parseWav(bytes);
    expect(wav.dataSize).toBe(9);
    expect(bytes.length).toBe(54);
    expect(wav.riffSize).toBe(bytes.length - 8);
  });

  it('scales and clamps pcm16', () => {
    const bytes = encodeWav(Float64Array.of(1, -1, 2, 0), {
      sampleRate: 48000,
      format: 'pcm16',
      channels: 1,
    });
    const { view, dataOffset } = parseWav(bytes);
    const values = [0, 1, 2, 3].map((i) => view.getInt16(dataOffset + 2 * i, true));
    expect(values).toEqual([32767, -32767, 32767, 0]);
  });

  it('round-trips float32 and duplicates mono into stereo', () => {
    const input = [0.5, -0.25, 1];
    const bytes = encodeWav(Float64Array.from(input), {
      sampleRate: 48000,
      format: 'float32',
      channels: 2,
    });
    const { view, dataOffset } = parseWav(bytes);
    input.forEach((value, i) => {
      expect(view.getFloat32(dataOffset + 8 * i, true)).toBe(value);
      expect(view.getFloat32(dataOffset + 8 * i + 4, true)).toBe(value);
    });
  });

  it('writes smpl only when a loop is given', () => {
    const options = { sampleRate: 48000, format: 'pcm16', channels: 1 } as const;
    const mono = new Float64Array(100);
    expect(parseWav(encodeWav(mono, options)).smpl).toBeUndefined();

    const whole = encodeWav(mono, { ...options, loop: { midi: 36, cents: 0 } });
    expect(parseWav(whole).smpl).toEqual({ unityNote: 36, loops: 1, start: 0, end: 99 });
    expect(parseWav(whole).riffSize).toBe(whole.length - 8);

    const part = encodeWav(mono, { ...options, loop: { midi: 60, cents: 0, start: 10, end: 50 } });
    expect(parseWav(part).smpl).toEqual({ unityNote: 60, loops: 1, start: 10, end: 50 });
  });
});

describe('naming', () => {
  it('builds a file stem for every source', () => {
    for (const source of SOURCE_KINDS) {
      for (const midi of [12, 37, 84]) {
        const stem = fileStem(makeRecipe({ source, midi }));
        expect(stem).toMatch(/^[A-G]s?\d-m\d{2}_[a-z]+-[a-z]+_sc_[0-9A-F]{4}$/);
        expect(stem).not.toContain('_wt');
      }
    }
  });

  it('names the dominant shaping', () => {
    expect(shapeWord(makeRecipe())).toBe('pure');
    expect(shapeWord(makeRecipe({ params: { fold: 0.5 } }))).toBe('fold');
    expect(shapeWord(makeRecipe({ params: { bits: 0.7 } }))).toBe('crush');
  });
});

describe('export', () => {
  it('summarises target formats', () => {
    expect(formatSummary(TARGETS.digitakt2.format)).toBe('48 kHz · 16-bit · mono · 768 kbit/s');
    expect(formatSummary(TARGETS.tonverk.format)).toBe(
      '48 kHz · 32-bit float · mono · 1,536 kbit/s',
    );
    expect(DEFAULT_CUSTOM.loopChunk).toBe(true);
  });

  it('exports a single WAV', () => {
    const recipe = makeRecipe({ midi: 36 });
    const file = exportSingle(recipe, TARGETS.digitakt2.format);
    expect(file.name).toBe(`${fileStem(recipe)}.wav`);
    const wav = parseWav(file.bytes);
    expect(wav.dataSize / wav.blockAlign).toBe(734);
  });

  it('exports a zip for both devices', () => {
    const recipe = makeRecipe({ midi: 36, params: { drive: 0.3 } });
    const stem = fileStem(recipe);
    const files = unzipSync(exportBoth(recipe).bytes);
    const digitakt = `Digitakt II/${stem}.wav`;
    const tonverk = `Tonverk/${stem}.wav`;
    expect(Object.keys(files).sort()).toEqual(
      [digitakt, tonverk, 'recipe.json', 'README.txt'].sort(),
    );
    expect(parseRecipe(JSON.parse(strFromU8(files['recipe.json']!)))).toEqual(recipe);
    expect(parseWav(files[digitakt]!)).toMatchObject({ tag: 1, bits: 16, channels: 1 });
    expect(parseWav(files[tonverk]!)).toMatchObject({ tag: 3, bits: 32, channels: 1 });
  });
});
