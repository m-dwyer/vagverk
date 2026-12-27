import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { planLoop } from '../src/model/pitch.ts';
import { download, expect, fileName, parseWav, readName, readout, test, undo } from './support.ts';

const plays = (page: Page) => page.getByRole('button', { name: /^Play variation/ });

async function make(page: Page) {
  await page.getByRole('button', { name: 'Make 12 variations' }).click();
  await expect(plays(page)).toHaveCount(12, { timeout: 30_000 });
}

test('auditioning a variation leaves the sound alone', async ({ app }) => {
  const name = await readName(app);
  await make(app);
  await plays(app).nth(2).click();
  await expect(readout(app)).toContainText('Variation 3');
  await expect(app.locator('.play')).toHaveText('Stop');
  await plays(app).nth(2).click();
  await expect(app.locator('.play')).toHaveText('Play');
  await expect(fileName(app)).toHaveText(name);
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
