import { unzipSync } from 'fflate';
import { planLoop } from '../src/model/pitch.ts';
import type { Wav } from './support.ts';
import { download, expect, exportButton, parseWav, pickTarget, readName, test } from './support.ts';

const FRAMES = planLoop(36, 48_000).length;

const TARGETS = [
  { id: 'digitakt2', code: 1, bits: 16, loopChunk: false },
  { id: 'tonverk', code: 3, bits: 32, loopChunk: false },
  { id: 'custom', code: 1, bits: 24, loopChunk: true },
] as const;

/** The step from the last sample back to the first is no bigger than the steps inside. */
function expectCleanJoin({ samples }: Wav) {
  const wave = samples[0]!;
  let largest = 0;
  for (let i = 1; i < wave.length; i++) {
    largest = Math.max(largest, Math.abs(wave[i]! - wave[i - 1]!));
  }
  expect(largest).toBeGreaterThan(0);
  expect(Math.abs(wave[0]! - wave[wave.length - 1]!)).toBeLessThanOrEqual(largest * 1.5 + 0.001);
}

for (const target of TARGETS) {
  test(`exports a single wave for ${target.id}`, async ({ app }) => {
    await pickTarget(app, target.id);
    const name = await readName(app);
    const file = await download(app, exportButton(app));
    expect(file.name).toBe(name);
    expect(file.name).toMatch(/_sc_[0-9A-F]{4}\.wav$/);
    const wav = parseWav(file.bytes);
    expect(wav).toMatchObject({
      code: target.code,
      bits: target.bits,
      channels: 1,
      sampleRate: 48_000,
      frames: FRAMES,
    });
    expect(wav.chunks.includes('smpl')).toBe(target.loopChunk);
    expectCleanJoin(wav);
  });
}

test('exports a single wave for both devices as a ZIP', async ({ app }) => {
  await pickTarget(app, 'both');
  await expect(exportButton(app)).toHaveText('Export both as ZIP');
  const name = await readName(app);
  const file = await download(app, exportButton(app));
  expect(file.name).toBe(name);
  const stem = name.replace(/^vagverk_/, '').replace(/\.zip$/, '');
  const entries = unzipSync(file.bytes);
  expect(Object.keys(entries).sort()).toEqual(
    [`Digitakt II/${stem}.wav`, `Tonverk/${stem}.wav`, 'README.txt', 'recipe.json'].sort(),
  );
  for (const [folder, bits] of [
    ['Digitakt II', 16],
    ['Tonverk', 32],
  ] as const) {
    const wav = parseWav(entries[`${folder}/${stem}.wav`]!);
    expect(wav).toMatchObject({ bits, channels: 1, sampleRate: 48_000, frames: FRAMES });
    expectCleanJoin(wav);
  }
});
