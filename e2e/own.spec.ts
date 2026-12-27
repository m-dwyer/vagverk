import type { Page } from '@playwright/test';
import { parseFormula } from '../src/model/formula.ts';
import {
  centre,
  choose,
  expect,
  fileName,
  readName,
  readout,
  recordings,
  reload,
  test,
  undo,
  waitForSave,
} from './support.ts';

async function openOwn(page: Page, tab: 'draw' | 'formula' | 'import') {
  await choose(page, 'source-own');
  await expect(fileName(page)).toHaveText(/_own-/);
  await choose(page, `own-tab-${tab}`);
}

test('a drawn stroke is one undo step', async ({ app }) => {
  await openOwn(app, 'draw');
  const pad = app.locator('.draw-pad');
  await centre(pad);
  const box = (await pad.boundingBox())!;
  const before = await readName(app);
  await app.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2);
  await app.mouse.down();
  await app.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.8, { steps: 6 });
  await app.mouse.up();
  await expect(fileName(app)).not.toHaveText(before);
  await undo(app);
  await expect(fileName(app)).toHaveText(before);
});

test('a formula changes the wave, and a broken one explains itself', async ({ app }) => {
  await openOwn(app, 'formula');
  const field = app.locator('#own-formula');
  const error = app.locator('#own-formula-error .own-error');
  const start = await readName(app);
  await field.fill('sin(2*pi*x) + 0.5*sin(6*pi*x)');
  await expect(fileName(app)).not.toHaveText(start);
  const good = await readName(app);

  const parsed = parseFormula('foo(x');
  await field.fill('foo(x');
  await expect(error).toHaveText(parsed.ok ? '' : parsed.message);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(fileName(app)).toHaveText(good);

  await field.fill('sin(2*pi*x + 6*m*sin(4*pi*x))');
  await expect(error).toHaveCount(0);
  await expect(fileName(app)).not.toHaveText(good);
});

test('an imported recording becomes a wave, then a wavetable, and is kept', async ({ app }) => {
  await openOwn(app, 'import');
  const start = await readName(app);
  await app.locator('#own-file').setInputFiles(recordings().bright);
  await expect(app.getByText(/Sounds like A3, 1(09|10)\.\d Hz/)).toBeVisible({ timeout: 30_000 });
  await expect(fileName(app)).not.toHaveText(start);
  await choose(app, 'own-table');
  await expect(app.locator('#macro-motion')).toHaveValue('1');
  await expect(readout(app)).toContainText('of 64', { timeout: 30_000 });
  const name = await readName(app);
  await waitForSave(app);
  await reload(app);
  await expect(fileName(app)).toHaveText(name);
});

test('noise has no clear pitch and a broken file is refused', async ({ app }) => {
  await openOwn(app, 'import');
  const { noise, broken } = recordings();
  await app.locator('#own-file').setInputFiles(noise);
  await expect(app.getByText(/No clear pitch/)).toBeVisible({ timeout: 30_000 });
  const name = await readName(app);
  await app.locator('#own-file').setInputFiles(broken);
  await expect(app.getByText("Couldn't read that file as audio.")).toBeVisible();
  await expect(fileName(app)).toHaveText(name);
});
