import type { Page } from '@playwright/test';
import {
  choose,
  chooseKind,
  expect,
  fileName,
  overflow,
  readout,
  setSlider,
  test,
} from './support.ts';

test.use({ viewport: { width: 360, height: 800 } });

async function expectNoOverflow(page: Page) {
  for (const form of ['soft', 'faceplate', 'mono']) {
    await choose(page, `look-style-${form}`);
    await expect(page.locator('html')).toHaveAttribute('data-style', form);
    await expect.poll(() => overflow(page), form).toBeLessThanOrEqual(0);
  }
}

async function everythingOn(page: Page) {
  await chooseKind(page, 'loop');
  await setSlider(page, 'macro-motion', 0.6);
  await setSlider(page, 'macro-thick', 0.6);
  await choose(page, 'fx-on');
  await expect(fileName(page)).toHaveText(/_lp_/);
}

test('instant mode fits with everything on', async ({ app }) => {
  await everythingOn(app);
  await expectNoOverflow(app);
});

test('deep mode fits with everything on', async ({ app }) => {
  await everythingOn(app);
  await app.keyboard.press('m');
  await expect(app.getByRole('heading', { name: 'Layers' })).toBeVisible();
  await expectNoOverflow(app);
});

test('your own wave fits', async ({ app }) => {
  await choose(app, 'source-own');
  await expect(app.locator('.draw-pad')).toBeVisible();
  await expectNoOverflow(app);
});

test('hits mode fits with a kit', async ({ app }) => {
  await choose(app, 'mode-hits');
  await app.getByRole('button', { name: 'Make a kit' }).click();
  await expect(app.locator('.tile')).toHaveCount(8, { timeout: 30_000 });
  await expectNoOverflow(app);
});

test('stacked factory presets load and fit', async ({ app }) => {
  for (const name of ['Dub Chord', 'Long Night', 'Hoover']) {
    await app.getByRole('button', { name: 'Presets', exact: true }).click();
    await app.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(app.locator('.preset-name')).toHaveText(name);
    await expect(readout(app)).toContainText('s loop');
    await expect.poll(() => overflow(app), name).toBeLessThanOrEqual(0);
  }
});
