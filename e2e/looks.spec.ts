import { COLOURS, FORMS } from '../src/ui/look.ts';
import { choose, expect, exportGap, overflow, reload, test } from './support.ts';

for (const form of FORMS) {
  test(`${form.label} in every colour keeps Export clear and the page unscrolled sideways`, async ({
    app,
  }) => {
    await choose(app, `look-style-${form.id}`);
    for (const colour of COLOURS) {
      await choose(app, `look-colour-${colour.id}`);
      const root = app.locator('html');
      await expect(root).toHaveAttribute('data-colour', colour.id);
      await expect(root).toHaveAttribute('data-style', form.id);
      await expect.poll(() => exportGap(app), colour.id).toBeGreaterThanOrEqual(0);
      expect(await overflow(app), colour.id).toBeLessThanOrEqual(0);
      const background = await app.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
      );
      await expect(app.locator('meta[name="theme-color"]')).toHaveAttribute('content', background);
    }
  });
}

test('the look menu stays open while choosing and closes on Escape', async ({ app }) => {
  await app.getByRole('button', { name: 'Look', exact: true }).click();
  const menu = app.locator('#look-menu');
  await expect(menu).toBeVisible();
  await app.locator('label.swatch', { hasText: 'Sage' }).click();
  await expect(app.locator('html')).toHaveAttribute('data-colour', 'sage');
  await expect(menu).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('the look survives a reload', async ({ app }) => {
  await choose(app, 'look-colour-amber');
  await choose(app, 'look-style-mono');
  await reload(app);
  await expect(app.locator('html')).toHaveAttribute('data-colour', 'amber');
  await expect(app.locator('html')).toHaveAttribute('data-style', 'mono');
});
