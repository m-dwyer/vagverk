import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import {
  choose,
  download,
  expect,
  exportButton,
  exportGap,
  fileName,
  parseWav,
  readName,
  setSlider,
  test,
  undo,
} from './support.ts';

async function openHits(page: Page) {
  await choose(page, 'mode-hits');
  await expect(fileName(page)).toHaveText(/_hit_[0-9A-F]+\.wav$/);
}

test('the hits page opens on a kick with Export clear', async ({ app }) => {
  await openHits(app);
  await expect(fileName(app)).toHaveText(/_kick-/);
  expect(await exportGap(app)).toBeGreaterThanOrEqual(0);
});

test('each kind loads, and a slider change can be undone', async ({ app }) => {
  await openHits(app);
  for (const kind of ['hat', 'clap', 'zap', 'kick']) {
    await choose(app, `shot-${kind}`);
    await expect(fileName(app)).toHaveText(new RegExp(`_${kind}-`));
  }
  const before = await readName(app);
  await setSlider(app, 'shot-drive', 0.8);
  await expect(fileName(app)).not.toHaveText(before);
  await undo(app);
  await expect(fileName(app)).toHaveText(before);
});

test('exports a hit', async ({ app }) => {
  await openHits(app);
  const name = await readName(app);
  const file = await download(app, exportButton(app));
  expect(file.name).toBe(name);
  const wav = parseWav(file.bytes);
  expect(wav).toMatchObject({ code: 1, bits: 16, channels: 1, sampleRate: 48_000 });
  expect(wav.frames).toBeGreaterThan(96);
  expect(wav.samples[0]!.some((value) => Math.abs(value) > 0.1)).toBe(true);
});

test('a kit exports as a chain and as a ZIP', async ({ app }) => {
  await openHits(app);
  await app.getByRole('button', { name: 'Make a kit' }).click();
  await expect(app.locator('.tile')).toHaveCount(8, { timeout: 30_000 });
  const chain = await download(app, app.getByRole('button', { name: 'Export as one chain' }));
  expect(chain.name).toMatch(/^kit_ch8_[0-9A-F]+\.wav$/);
  expect(parseWav(chain.bytes).frames % 8).toBe(0);
  const kit = await download(app, app.getByRole('button', { name: 'Export all 8' }));
  expect(kit.name).toMatch(/^vagverk_kit_8_[0-9A-F]+\.zip$/);
  const wavs = Object.keys(unzipSync(kit.bytes)).filter((entry) => entry.endsWith('.wav'));
  expect(wavs).toHaveLength(8);
});

test('a hit preset can be saved and loaded from another mode', async ({ app }) => {
  await openHits(app);
  await app.keyboard.press('Meta+s');
  await app.locator('#save-name').fill('My hit');
  await app.keyboard.press('Enter');
  await expect(app.locator('.preset-name')).toHaveText('My hit');
  const hit = await readName(app);
  await app.keyboard.press('m');
  await expect(fileName(app)).not.toHaveText(hit);
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await app.getByRole('button', { name: /^My hit/ }).click();
  await expect(app.locator('#mode-hits')).toBeChecked();
  await expect(fileName(app)).toHaveText(hit);
});

test('K plays its note and B makes a kit', async ({ app }) => {
  await openHits(app);
  await app.keyboard.down('k');
  await expect(app.locator('.key-on')).toHaveAttribute('aria-label', /^C\d$/);
  await app.keyboard.up('k');
  await expect(app.locator('.key-on')).toHaveCount(0);
  await expect(app.locator('.tile')).toHaveCount(0);
  await app.keyboard.press('b');
  await expect(app.locator('.tile')).toHaveCount(8, { timeout: 30_000 });
});
