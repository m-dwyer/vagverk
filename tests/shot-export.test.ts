import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { executeJob } from '../src/export/run.ts';
import { exportKit, exportKitChain, exportShot, shotSetup, shotStem } from '../src/export/shot.ts';
import { DEFAULT_CUSTOM } from '../src/export/targets.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot, SHOT_KINDS, shotKit } from '../src/model/shot.ts';

const recipe = makeRecipe({ midi: 36 });
const kit = shotKit(3, makeShot());

function wav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    tag: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bits: view.getUint16(34, true),
    data: bytes.subarray(44, 44 + view.getUint32(40, true)),
  };
}

const hasLoop = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes).includes('smpl');

describe('hit names and setup', () => {
  it('matches the pattern for every kind', () => {
    for (const kind of SHOT_KINDS) {
      expect(shotStem(makeShot({ kind }), recipe)).toMatch(
        new RegExp(
          `^[A-G]s?\\d-m\\d+_${kind}-(hard|crushed|noisy|long|short|clean)_hit_[0-9A-F]{4}$`,
        ),
      );
    }
    expect(shotStem(makeShot({ midi: 24, drive: 0.8 }), recipe)).toMatch(/^C2-m24_kick-hard_hit_/);
  });

  it('gives setup steps', () => {
    expect(shotSetup('digitakt2')).toHaveLength(3);
    expect(shotSetup('tonverk')).toHaveLength(2);
    expect(shotSetup('custom')).toEqual([]);
  });
});

describe('exportShot', () => {
  it('writes mono device files without a loop chunk', () => {
    for (const [target, tag, bits] of [
      ['digitakt2', 1, 16],
      ['tonverk', 3, 32],
      ['custom', 1, 24],
    ] as const) {
      const file = exportShot(makeShot(), recipe, target, { ...DEFAULT_CUSTOM, channels: 2 });
      expect(file.name).toBe(`${shotStem(makeShot(), recipe)}.wav`);
      expect(wav(file.bytes)).toMatchObject({ tag, bits, channels: 1, sampleRate: 48000 });
      expect(hasLoop(file.bytes)).toBe(false);
    }
  });

  it('zips a folder per device for both', () => {
    const stem = shotStem(makeShot(), recipe);
    const file = exportShot(makeShot(), recipe, 'both', DEFAULT_CUSTOM);
    expect(file.name).toBe(`vagverk_${stem}.zip`);
    expect(Object.keys(unzipSync(file.bytes)).sort()).toEqual(
      [`Digitakt II/${stem}.wav`, `Tonverk/${stem}.wav`, 'README.txt', 'shot.json'].sort(),
    );
  });
});

describe('kits', () => {
  it('zips every hit for each device', () => {
    const names = Object.keys(unzipSync(exportKit(kit, recipe, 'both', DEFAULT_CUSTOM).bytes));
    for (const shot of kit) {
      for (const folder of ['Digitakt II', 'Tonverk']) {
        expect(names).toContain(`${folder}/${shotStem(shot, recipe)}.wav`);
      }
    }
    expect(names).toHaveLength(2 * kit.length + 2);
    const one = exportKit(kit, recipe, 'tonverk', DEFAULT_CUSTOM);
    expect(one.mime).toBe('application/zip');
    expect(Object.keys(unzipSync(one.bytes))).toHaveLength(kit.length + 2);
  });

  it('chains equal slices, each starting with its own hit', () => {
    const chain = exportKitChain(kit, recipe, 'digitakt2', DEFAULT_CUSTOM);
    expect(chain.name).toMatch(/^kit_ch8_[0-9A-F]{4}\.wav$/);
    const { data } = wav(chain.bytes);
    const hits = kit.map(
      (shot) => wav(exportShot(shot, recipe, 'digitakt2', DEFAULT_CUSTOM).bytes).data,
    );
    const slice = Math.max(...hits.map((hit) => hit.length));
    expect(data.length).toBe(8 * slice);
    hits.forEach((hit, i) => {
      const part = data.subarray(i * slice, (i + 1) * slice);
      expect(part.subarray(0, hit.length)).toEqual(hit);
      expect(part.subarray(hit.length).every((byte) => byte === 0)).toBe(true);
    });
  });

  it('pads five hits to eight slices', () => {
    const file = exportKitChain(kit.slice(0, 5), recipe, 'tonverk', DEFAULT_CUSTOM);
    expect(file.name).toMatch(/^kit_ch8_/);
    expect(wav(file.bytes).data.length % (8 * 4)).toBe(0);
  });

  it('runs the same through a job', () => {
    const custom = DEFAULT_CUSTOM;
    const shot = makeShot();
    const target = 'digitakt2';
    expect(executeJob({ kind: 'shot', shot, recipe, target, custom })).toEqual(
      exportShot(shot, recipe, target, custom),
    );
    for (const chain of [false, true]) {
      const job = executeJob({ kind: 'kit', shots: kit, recipe, chain, target, custom });
      const direct = (chain ? exportKitChain : exportKit)(kit, recipe, target, custom);
      expect(job.name).toBe(direct.name);
      // Zip entries carry the time they were written, so compare the contents.
      if (chain) expect(job.bytes).toEqual(direct.bytes);
      else expect(unzipSync(job.bytes)).toEqual(unzipSync(direct.bytes));
    }
  });
});
