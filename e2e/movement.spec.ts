import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { planLoop } from '../src/model/pitch.ts';
import {
  choose,
  chooseKind,
  download,
  expect,
  exportButton,
  fileName,
  parseWav,
  pickTarget,
  readName,
  readout,
  reload,
  setSlider,
  test,
  undo,
  waitForSave,
} from './support.ts';

const SLICE = planLoop(36, 48_000).length;

async function startMoving(page: Page, motion = 0.8) {
  await chooseKind(page, 'wavetable');
  await setSlider(page, 'macro-motion', motion);
  await expect(readout(page)).toContainText('of 64', { timeout: 30_000 });
}

test('motion turns the sound into a table', async ({ app }) => {
  await startMoving(app);
  await expect(fileName(app)).toHaveText(/_ch64_[0-9A-F]+\.wav$/);
  await expect(exportButton(app)).toHaveText('Export chain');
});

test('exports a Digitakt II chain', async ({ app }) => {
  await startMoving(app);
  const file = await download(app, exportButton(app));
  expect(file.name).toMatch(/_ch64_[0-9A-F]+\.wav$/);
  expect(parseWav(file.bytes)).toMatchObject({
    code: 1,
    bits: 16,
    channels: 1,
    sampleRate: 48_000,
    frames: 64 * SLICE,
  });
});

test('exports a Tonverk wavetable, gliding and stepped', async ({ app }) => {
  await startMoving(app);
  await pickTarget(app, 'tonverk');
  await expect(exportButton(app)).toHaveText('Export wavetable');
  await expect(fileName(app)).toHaveText(/_tbl_[0-9A-F]+_wt2048\.wav$/);
  const smooth = await download(app, exportButton(app));
  expect(parseWav(smooth.bytes)).toMatchObject({
    code: 3,
    bits: 32,
    channels: 1,
    sampleRate: 48_000,
    frames: 64 * 2048,
  });

  await app.getByText('Step between waves instead of gliding').click();
  await expect(fileName(app)).toHaveText(/_tbl_[0-9A-F]+_wt512r\.wav$/);
  const stepped = await download(app, exportButton(app));
  expect(stepped.name).toMatch(/_wt512r\.wav$/);
  expect(parseWav(stepped.bytes).frames).toBe(64 * 512);
});

test('exports a table for both devices', async ({ app }) => {
  await startMoving(app);
  await pickTarget(app, 'both');
  const file = await download(app, exportButton(app));
  expect(file.name).toMatch(/^vagverk_.*_ch64_[0-9A-F]+\.zip$/);
  const entries = unzipSync(file.bytes);
  const names = Object.keys(entries);
  expect(names).toContain('sound.json');
  expect(names).toContain('README.txt');
  const chain = names.find((n) => /^Digitakt II\/.*_ch64_.*\.wav$/.test(n))!;
  const table = names.find((n) => /^Tonverk\/.*_tbl_.*\.wav$/.test(n))!;
  expect(parseWav(entries[chain]!).frames).toBe(64 * SLICE);
  expect(parseWav(entries[table]!).frames).toBe(64 * 2048);
});

test('the end sound is edited apart from the start, and undo returns to one wave', async ({
  app,
}) => {
  const still = await readName(app);
  const dirt = await app.locator('#macro-dirt').inputValue();
  await startMoving(app);
  const moving = await readName(app);
  await choose(app, 'edit-end');
  await expect(readout(app)).toContainText('End sound');
  await setSlider(app, 'macro-dirt', 0.7);
  await expect(fileName(app)).not.toHaveText(moving);
  await choose(app, 'edit-start');
  await expect(app.locator('#macro-dirt')).toHaveValue(dirt);
  // Dirt, Motion and the kind.
  await undo(app);
  await undo(app);
  await undo(app);
  await expect(fileName(app)).toHaveText(still);
});

test('movement survives a reload', async ({ app }) => {
  await startMoving(app, 0.6);
  const name = await readName(app);
  await waitForSave(app);
  await reload(app);
  await expect(fileName(app)).toHaveText(name);
  await expect(app.locator('#macro-motion')).toHaveValue('0.6');
});

test('start and end can be swapped', async ({ app }) => {
  await startMoving(app);
  const name = await readName(app);
  await app.keyboard.press('m');
  await app.getByRole('button', { name: 'Swap start and end' }).click();
  await expect(fileName(app)).not.toHaveText(name);
});

test('dragging across the display moves the position', async ({ app }) => {
  await startMoving(app);
  await choose(app, 'view-table');
  const display = app.locator('.display-canvas');
  await expect(display).toHaveAttribute('aria-label', /^Wavetable:/);
  const box = (await display.boundingBox())!;
  const y = box.y + box.height / 2;
  await app.mouse.move(box.x + 40, y);
  await app.mouse.down();
  await app.mouse.move(box.x + box.width - 2, y, { steps: 6 });
  await expect(app.locator('#position')).toHaveValue('1');
  await app.mouse.move(box.x + 2, y, { steps: 6 });
  await expect(app.locator('#position')).toHaveValue('0');
  await app.mouse.up();
});

test('a held wave scans again after Motion changes, at the last speed', async ({ app }) => {
  await startMoving(app);
  await app.locator('.play').click();
  const position = app.locator('#position');

  await setSlider(app, 'position', 0.5);
  await expect(readout(app)).toContainText('Held on wave 33 of 64');
  await expect(app.locator('#scan-off')).toBeChecked();
  await setSlider(app, 'macro-motion', 0.7);
  await expect(app.locator('#scan-slow')).toBeChecked();
  await expect(readout(app)).not.toContainText('Held');
  await expect.poll(() => position.inputValue()).not.toBe('0.5');

  await choose(app, 'scan-fast');
  await setSlider(app, 'position', 0.5);
  await expect(app.locator('#scan-off')).toBeChecked();
  await setSlider(app, 'macro-motion', 0.6);
  await expect(app.locator('#scan-fast')).toBeChecked();
  await expect.poll(() => position.inputValue()).not.toBe('0.5');
});

test('going back to Start turns on a Scan that choosing End turned off', async ({ app }) => {
  await startMoving(app);
  await choose(app, 'scan-fast');
  await choose(app, 'edit-end');
  await expect(app.locator('#scan-off')).toBeChecked();
  await setSlider(app, 'macro-motion', 0.6);
  await expect(app.locator('#scan-off')).toBeChecked();
  await choose(app, 'edit-start');
  await expect(app.locator('#scan-fast')).toBeChecked();

  // A Position set on End is the person's own choice.
  await choose(app, 'edit-end');
  await setSlider(app, 'position', 0.3);
  await choose(app, 'edit-start');
  await expect(app.locator('#scan-off')).toBeChecked();
});

test('a reload after Off gives the last speed', async ({ app }) => {
  await startMoving(app);
  await choose(app, 'scan-fast');
  await choose(app, 'scan-off');
  await expect(readout(app)).toContainText('Held on wave');
  await waitForSave(app);
  await reload(app);
  await expect(app.locator('#scan-fast')).toBeChecked();
});

test('a click on the picture leaves Scan alone, and a drag turns it off', async ({ app }) => {
  await startMoving(app);
  await choose(app, 'view-table');
  const display = app.locator('.display-canvas');
  await expect(display).toHaveAttribute('aria-label', /^Wavetable:/);
  const box = (await display.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await app.mouse.move(x, y);
  await app.mouse.down();
  await app.mouse.move(x + 2, y);
  await app.mouse.up();
  await expect(app.locator('#scan-slow')).toBeChecked();
  await expect(app.locator('#position')).toHaveValue('0');

  await app.mouse.move(x, y);
  await app.mouse.down();
  await app.mouse.move(x + 40, y, { steps: 4 });
  await app.mouse.up();
  await expect(app.locator('#scan-off')).toBeChecked();
  await expect(readout(app)).toContainText('Held on wave');
});

test('choosing Wavetable or loading a moving preset turns Scan on', async ({ app }) => {
  await startMoving(app);
  await choose(app, 'scan-off');
  await chooseKind(app, 'single');
  await chooseKind(app, 'wavetable');
  await expect(app.locator('#scan-slow')).toBeChecked();

  await choose(app, 'scan-off');
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await app.getByRole('button', { name: /^Acid Sweep/ }).click();
  await expect(app.locator('.preset-name')).toHaveText('Acid Sweep');
  await expect(app.locator('#scan-slow')).toBeChecked();
});

test('moving factory presets load as tables', async ({ app }) => {
  for (const name of ['Acid Sweep', 'Fog Bank', 'Aah to Ooh', 'Boot Sequence']) {
    await app.getByRole('button', { name: 'Presets', exact: true }).click();
    await app.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(app.locator('.preset-name')).toHaveText(name);
    await expect(fileName(app)).toHaveText(/_ch\d+_[0-9A-F]+\.wav$/);
    await expect(readout(app)).toContainText(/Wave \d+ of \d+/);
  }
});
