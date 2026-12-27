import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { exportOctaves } from '../src/export/octaves.ts';
import { exportPack, exportSingle } from '../src/export/pack.ts';
import type { ExportJob } from '../src/export/run.ts';
import { executeJob } from '../src/export/run.ts';
import { exportStack, stackFormat, stackStem, stackSummary } from '../src/export/stack.ts';
import { DEFAULT_TABLE_OPTIONS, exportChain } from '../src/export/table.ts';
import { DEFAULT_CUSTOM, loopSetup, TARGETS } from '../src/export/targets.ts';
import { makeRecipe, parseRecipe } from '../src/model/recipe.ts';
import { makeStack, parseStack } from '../src/model/stack.ts';
import type { Sound } from '../src/model/table.ts';
import { hashSound, NO_TABLE, parseTable } from '../src/model/table.ts';

const recipe = makeRecipe({ midi: 36 });
const still: Sound = { recipe, style: 'acid', table: NO_TABLE };
const thick: Sound = { ...still, stack: makeStack({ thick: 0.5, voices: 3, seconds: 1 }) };
const chord: Sound = {
  ...still,
  stack: makeStack({ thick: 0.5, chord: 'min7', voices: 3, seconds: 1 }),
};

function wav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blockAlign = view.getUint16(32, true);
  return {
    view,
    tag: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bits: view.getUint16(34, true),
    frames: view.getUint32(40, true) / blockAlign,
  };
}

describe('loop names and summaries', () => {
  it('names a loop after its chord or its shape', () => {
    expect(stackStem(thick)).toBe(`C3-m36_saw-pure_lp_${hashSound(thick)}`);
    expect(stackStem(chord)).toBe(`C3-m36_saw-min7_lp_${hashSound(chord)}`);
    for (const sound of [thick, chord]) expect(stackStem(sound)).not.toContain('_wt');
  });

  it('summarises notes and voices', () => {
    const sound = { ...still, stack: makeStack({ thick: 0.5, chord: 'minor' }) };
    expect(stackSummary(sound, stackFormat('digitakt2', DEFAULT_CUSTOM))).toBe(
      '2 s loop · 3 notes × 7 voices · 48 kHz · 16-bit · stereo',
    );
    const single = { ...still, stack: makeStack({ chord: 'octave' }) };
    expect(stackSummary(single, DEFAULT_CUSTOM)).toBe(
      '2 s loop · 2 notes × 1 voice · 48 kHz · 24-bit · mono',
    );
  });

  it('gives loop setup steps', () => {
    expect(loopSetup('digitakt2')).toEqual(TARGETS.digitakt2.setup);
    expect(loopSetup('tonverk')).toHaveLength(3);
    expect(loopSetup('custom')).toEqual([]);
  });
});

describe('exportStack', () => {
  it('writes stereo device loops of the asked length', () => {
    const sound = { ...still, stack: makeStack({ thick: 0.5, voices: 3 }) };
    const expected = [
      ['digitakt2', 1, 16],
      ['tonverk', 3, 32],
    ] as const;
    for (const [target, tag, bits] of expected) {
      const file = wav(exportStack(sound, target, DEFAULT_CUSTOM).bytes);
      expect(file).toMatchObject({ tag, bits, channels: 2, sampleRate: 48000 });
      expect(Math.abs(file.frames - 96000), target).toBeLessThanOrEqual(734);
    }
  });

  it('averages the channels of a custom mono file', () => {
    const format = { ...DEFAULT_CUSTOM, format: 'float32', loopChunk: false } as const;
    const stereo = wav(exportStack(thick, 'custom', { ...format, channels: 2 }).bytes);
    const mono = wav(exportStack(thick, 'custom', format).bytes);
    expect(mono.channels).toBe(1);
    expect(mono.frames).toBe(stereo.frames);
    for (let n = 0; n < mono.frames; n += 97) {
      const left = stereo.view.getFloat32(44 + 8 * n, true);
      const right = stereo.view.getFloat32(48 + 8 * n, true);
      expect(mono.view.getFloat32(44 + 4 * n, true)).toBeCloseTo((left + right) / 2, 6);
    }
  });

  it('zips both devices with the sound', () => {
    const file = exportStack(chord, 'both', DEFAULT_CUSTOM);
    const stem = stackStem(chord);
    expect(file.name).toBe(`vagverk_${stem}.zip`);
    const files = unzipSync(file.bytes);
    expect(Object.keys(files).sort()).toEqual(
      [`Digitakt II/${stem}.wav`, `Tonverk/${stem}.wav`, 'sound.json', 'README.txt'].sort(),
    );
    const saved = JSON.parse(strFromU8(files['sound.json']!));
    expect(parseRecipe(saved.recipe)).toEqual(chord.recipe);
    expect(parseTable(saved.table)).toEqual(chord.table);
    expect(parseStack(saved.stack)).toEqual(chord.stack);
  });
});

describe('executeJob', () => {
  // Zip entries carry the time they were written.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it('gives the same bytes as the direct functions', () => {
    const options = DEFAULT_TABLE_OPTIONS;
    const custom = DEFAULT_CUSTOM;
    const format = { kind: 'custom', format: custom } as const;
    const items = [{ recipe }];
    const jobs: [ExportJob, () => { bytes: Uint8Array }][] = [
      [
        { kind: 'sound', sound: still, target: 'tonverk', options, custom },
        () => exportSingle(recipe, TARGETS.tonverk.format),
      ],
      [{ kind: 'octaves', sound: still }, () => exportOctaves(still)],
      [
        { kind: 'pack', items, format, label: 'x', presetsJson: '', options },
        () => exportPack(items, format, 'x', '', options),
      ],
      [
        { kind: 'chain', recipes: [recipe, recipe], target: 'digitakt2', options, custom },
        () => exportChain([recipe, recipe], 'digitakt2', options, custom),
      ],
    ];
    for (const [job, direct] of jobs) {
      expect(executeJob(job).bytes, job.kind).toEqual(direct().bytes);
    }
    expect(
      executeJob({ kind: 'sound', sound: thick, target: 'digitakt2', options, custom }).bytes,
    ).toEqual(exportStack(thick, 'digitakt2', custom).bytes);
  });
});
