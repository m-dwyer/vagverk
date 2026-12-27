import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { planLoop } from '../src/model/pitch.ts';
import {
  chooseKind,
  download,
  expect,
  fileName,
  parseWav,
  pickTarget,
  readName,
  readout,
  setSlider,
  test,
  undo,
} from './support.ts';

const plays = (page: Page) => page.getByRole('button', { name: /^Play variation/ });

async function make(page: Page) {
  await page.getByRole('button', { name: 'Make 12 variations' }).click();
  await expect(plays(page)).toHaveCount(12, { timeout: 30_000 });
}

test('auditioning a variation makes it the sound until the tile is clicked again', async ({
  app,
}) => {
  const name = await readName(app);
  await make(app);
  const code = await app.locator('.tile-code').nth(2).innerText();
  await plays(app).nth(2).click();
  await expect(readout(app)).toHaveText(/^Variation 3/);
  await expect(fileName(app)).toContainText(code);
  await expect(app.locator('.play')).toHaveText('Stop');
  await plays(app).nth(2).click();
  await expect(app.locator('.play')).toHaveText('Play');
  await expect(fileName(app)).toHaveText(name);
});

test('an edit while auditioning starts from the variation and undoes in one step', async ({
  app,
}) => {
  const name = await readName(app);
  await make(app);
  const code = await app.locator('.tile-code').nth(2).innerText();
  await plays(app).nth(2).click();
  await expect(readout(app)).toHaveText(/^Variation 3/);
  const twist = Number(await app.locator('#macro-twist').inputValue());
  const target = twist > 0.5 ? twist - 0.01 : twist + 0.01;
  await setSlider(app, 'macro-twist', target);
  await expect(readout(app)).not.toContainText('Variation');
  const edited = await readName(app);
  expect(edited).not.toBe(name);
  await undo(app);
  await expect(fileName(app)).toHaveText(name);
  await app.getByRole('button', { name: 'Use variation 3', exact: true }).click();
  await expect(fileName(app)).toContainText(code);
  await setSlider(app, 'macro-twist', target);
  await expect(fileName(app)).toHaveText(edited);
});

test('a thick sound keeps the loop view while auditioning', async ({ app }) => {
  await chooseKind(app, 'loop');
  await setSlider(app, 'macro-thick', 0.7);
  const display = app.locator('.display-canvas');
  await expect(display).toHaveAttribute('aria-label', /^Loop:/);
  await make(app);
  await plays(app).nth(2).click();
  await expect(readout(app)).toHaveText(/^Variation 3/);
  await expect(display).toHaveAttribute('aria-label', /^Loop:/);
});

test('kept variations stay and export as a pack', async ({ app }) => {
  await make(app);
  for (const number of [2, 5]) {
    await app.getByRole('checkbox', { name: `Keep variation ${number}`, exact: true }).check();
  }
  const codes = app.locator('.tile-code');
  const kept = [await codes.nth(1).innerText(), await codes.nth(4).innerText()];
  const before = await codes.allInnerTexts();
  await app.getByRole('button', { name: 'Replace the rest' }).click();
  await expect.poll(() => codes.allInnerTexts(), { timeout: 30_000 }).not.toEqual(before);
  await expect(plays(app)).toHaveCount(12, { timeout: 30_000 });
  for (const code of kept) expect(await codes.allInnerTexts()).toContain(code);

  const pack = await download(app, app.getByRole('button', { name: 'Export 2 kept' }));
  expect(pack.name).toMatch(/^vagverk-pack_[a-z0-9-]+_2\.zip$/);
  const wavs = Object.keys(unzipSync(pack.bytes)).filter((entry) => entry.endsWith('.wav'));
  expect(wavs).toHaveLength(2);
});

/** Makes variations, keeps two and returns the WAVs of their pack. */
async function packTwo(page: Page) {
  await make(page);
  await expect(page.getByRole('button', { name: 'Export as one chain' })).toHaveCount(0);
  for (const number of [1, 2]) {
    await page.getByRole('checkbox', { name: `Keep variation ${number}`, exact: true }).check();
  }
  const pack = await download(page, page.getByRole('button', { name: 'Export 2 kept' }));
  return Object.entries(unzipSync(pack.bytes)).filter(([name]) => name.endsWith('.wav'));
}

test('variations of a wavetable export as wavetables', async ({ app }) => {
  await chooseKind(app, 'wavetable');
  await pickTarget(app, 'tonverk');
  const wavs = await packTwo(app);
  expect(wavs).toHaveLength(2);
  for (const [name] of wavs) expect(name).toMatch(/_wt2048\.wav$/);
});

test('variations of a loop export as stereo loops', async ({ app }) => {
  await chooseKind(app, 'loop');
  const wavs = await packTwo(app);
  expect(wavs).toHaveLength(2);
  for (const [name, bytes] of wavs) expect(parseWav(bytes).channels, name).toBe(2);
});

test('variations export as one chain', async ({ app }) => {
  await make(app);
  const chain = await download(app, app.getByRole('button', { name: 'Export as one chain' }));
  expect(chain.name).toMatch(/^C3-m36_mix_ch16_\w+\.wav$/);
  expect(parseWav(chain.bytes).frames).toBe(16 * planLoop(36, 48_000).length);
});

test('using a variation replaces the sound and can be undone', async ({ app }) => {
  const name = await readName(app);
  await make(app);
  await app.getByRole('button', { name: 'Use variation 1', exact: true }).click();
  await expect(fileName(app)).not.toHaveText(name);
  await undo(app);
  await expect(fileName(app)).toHaveText(name);
});

test('closing while making leaves no variations', async ({ app }) => {
  await make(app);
  await app.getByRole('button', { name: 'Make 12 more' }).click();
  await app.locator('.variations').getByRole('button', { name: 'Close' }).click();
  // Long enough for a batch still being made to have appeared.
  await app.waitForTimeout(1500);
  await expect(plays(app)).toHaveCount(0);
});
