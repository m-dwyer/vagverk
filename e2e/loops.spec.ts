import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { FX_FITS } from '../src/model/fx-fit.ts';
import {
  choose,
  chooseKind,
  download,
  expect,
  exportButton,
  exportGap,
  fileName,
  measure,
  parseWav,
  pickTarget,
  readName,
  readout,
  reload,
  setSlider,
  test,
  waitForSave,
} from './support.ts';

const NOTE = 48_000 / 734;
const decibels = (value: number) => 20 * Math.log10(value + 1e-9);

async function startLoop(page: Page) {
  await chooseKind(page, 'loop');
  await setSlider(page, 'macro-thick', 0.7);
  await expect(fileName(page)).toHaveText(/_lp_[0-9A-F]+\.wav$/);
  await expect(exportButton(page)).toHaveText('Export loop');
}

async function play(page: Page) {
  await page.locator('.play').click();
  await expect.poll(async () => (await measure(page)).rms[0]).toBeGreaterThan(0.001);
}

test('thick makes a stereo loop of the stated length', async ({ app }) => {
  await startLoop(app);
  await expect(app.locator('#view-loop')).toBeChecked();
  await expect(readout(app)).toContainText(/\d+ s loop/);
  const seconds = Number((await readout(app).innerText()).match(/(\d+) s loop/)![1]);
  const file = await download(app, exportButton(app));
  const wav = parseWav(file.bytes);
  expect(wav).toMatchObject({ code: 1, bits: 16, channels: 2, sampleRate: 48_000 });
  expect(wav.frames / (seconds * 48_000)).toBeGreaterThan(0.95);
  expect(wav.frames / (seconds * 48_000)).toBeLessThan(1.05);
});

test('a chord names the loop', async ({ app }) => {
  await startLoop(app);
  await app.selectOption('#stack-chord', 'min7');
  await expect(fileName(app)).toHaveText(/-min7_lp_/);
  await expect(readout(app)).toContainText('Minor 7');
});

test('exports a loop for both devices', async ({ app }) => {
  await startLoop(app);
  await pickTarget(app, 'both');
  const file = await download(app, exportButton(app));
  const stem = file.name.replace(/^vagverk_/, '').replace(/\.zip$/, '');
  const entries = unzipSync(file.bytes);
  expect(Object.keys(entries).sort()).toEqual(
    [`Digitakt II/${stem}.wav`, `Tonverk/${stem}.wav`, 'README.txt', 'sound.json'].sort(),
  );
  expect(parseWav(entries[`Digitakt II/${stem}.wav`]!)).toMatchObject({ bits: 16, channels: 2 });
  expect(parseWav(entries[`Tonverk/${stem}.wav`]!)).toMatchObject({ bits: 32, channels: 2 });
});

test('the octave set holds one file per octave and an SFZ', async ({ app }) => {
  await pickTarget(app, 'tonverk');
  await choose(app, 'octave-set');
  await expect(exportButton(app)).toHaveText('Export octave set');
  await expect(fileName(app)).toHaveText(/_oct_[0-9A-F]+\.zip$/);
  const file = await download(app, exportButton(app));
  const stem = file.name.replace(/\.zip$/, '');
  const notes = [12, 24, 36, 48, 60, 72, 84];
  const entries = unzipSync(file.bytes);
  expect(Object.keys(entries).sort()).toEqual(
    [
      ...notes.map((note) => `${stem}/${stem}_m${note}.wav`),
      `${stem}/${stem}.sfz`,
      'README.txt',
    ].sort(),
  );
  const sfz = Buffer.from(entries[`${stem}/${stem}.sfz`]!).toString();
  expect(sfz.match(/<region>/g)).toHaveLength(notes.length);
  for (const note of notes) {
    const wav = parseWav(entries[`${stem}/${stem}_m${note}.wav`]!);
    expect(wav).toMatchObject({ code: 3, channels: 1, sampleRate: 48_000 });
    expect(sfz).toContain(`loop_end=${wav.frames - 1}`);
  }
});

test('shaping for an effect changes the sound and shows a hint', async ({ app }) => {
  for (const id of ['bank', 'folder', 'warp']) {
    const before = await readName(app);
    await app.selectOption('#fx-fit', id);
    await expect(fileName(app)).not.toHaveText(before);
    await expect(app.locator('#fx-fit')).toHaveValue('');
    await expect(app.locator('main .notice')).toHaveText(FX_FITS.find((f) => f.id === id)!.hint);
  }
});

test('a moving loop keeps Export clear for every style and target', async ({ app }) => {
  await chooseKind(app, 'loop');
  await setSlider(app, 'macro-motion', 0.8);
  await setSlider(app, 'macro-thick', 0.6);
  await expect(fileName(app)).toHaveText(/_lp_/);
  for (const form of ['soft', 'faceplate', 'mono']) {
    await choose(app, `look-style-${form}`);
    for (const target of ['digitakt2', 'tonverk', 'both'] as const) {
      await pickTarget(app, target);
      await expect.poll(() => exportGap(app), `${form} ${target}`).toBeGreaterThanOrEqual(0);
    }
  }
});

test('a loop survives a reload', async ({ app }) => {
  await startLoop(app);
  const name = await readName(app);
  await waitForSave(app);
  await reload(app);
  await expect(fileName(app)).toHaveText(name);
  await expect(app.locator('#macro-thick')).toHaveValue('0.7');
});

test.describe('in the audio', () => {
  test.use({ tap: true });

  test('a single wave is mono and a thick one is stereo', async ({ app }) => {
    await play(app);
    expect((await measure(app)).difference).toBeLessThan(0.0001);
    await chooseKind(app, 'loop');
    await setSlider(app, 'macro-thick', 0.8);
    await expect.poll(async () => (await measure(app)).difference).toBeGreaterThan(0.001);
  });

  test('the notes of a chord are present', async ({ app }) => {
    await chooseKind(app, 'loop');
    await setSlider(app, 'macro-thick', 0.01);
    await app.selectOption('#stack-chord', 'min7');
    await play(app);
    const pitches = [0, 3, 7, 10, 1, 5].map((semitones) => NOTE * 2 ** (semitones / 12));
    await expect
      .poll(async () => {
        const { levels } = await measure(app, pitches);
        return Math.min(...levels.slice(0, 4)) - Math.max(...levels.slice(4));
      })
      .toBeGreaterThan(10);
  });

  test('preview effects change the sound, and turning them off restores it', async ({ app }) => {
    await play(app);
    // Both readings wait for a full analyser window of the same steady sound.
    await app.waitForTimeout(1000);
    const dry = await measure(app, [NOTE * 20]);
    await choose(app, 'fx-on');
    await setSlider(app, 'fx-cutoff', 0.25);
    await expect
      .poll(async () => (await measure(app, [NOTE * 20])).levels[0])
      .toBeLessThan(dry.levels[0]! - 12);

    await setSlider(app, 'fx-cutoff', 1);
    for (const effect of [
      'drive',
      'folder',
      'crush',
      'comb',
      'bank',
      'phaser',
      'chorus',
      'delay',
      'reverb',
    ]) {
      await app.selectOption('#fx-effect', effect);
      await setSlider(app, 'fx-amount', 0.7);
      await app.waitForTimeout(800);
      expect((await measure(app)).rms[0], effect).toBeGreaterThan(0.001);
    }

    await choose(app, 'fx-on');
    await expect
      .poll(async () => Math.abs(decibels((await measure(app)).rms[0]) - decibels(dry.rms[0])))
      .toBeLessThan(0.5);
  });
});
