import type { Page } from '@playwright/test';
import {
  centre,
  chooseKind,
  dragSlider,
  expect,
  fileName,
  readName,
  reload,
  scrollSettled,
  test,
  undo,
  waitForSave,
} from './support.ts';

async function openDeep(page: Page) {
  await page.keyboard.press('m');
  await expect(page.getByRole('heading', { name: 'Layers' })).toBeVisible();
  // Switching scrolls, which must not move things under the pointer mid-test.
  await scrollSettled(page);
}

const pins = (page: Page) => page.locator('.harmonic-pinned');
const bars = (page: Page) => page.locator('[role=slider][aria-label^="Harmonic"]');

async function harmonicsBox(page: Page) {
  const field = page.locator('.harmonics');
  await centre(field);
  return (await field.boundingBox())!;
}

test('M opens the deep sections', async ({ app }) => {
  // A loop with movement has every section.
  await chooseKind(app, 'wavetable');
  await chooseKind(app, 'loop');
  await openDeep(app);
  for (const name of ['Movement', 'Stack', 'Shape', 'Tone', 'Lo-fi', 'Harmonics']) {
    await expect(app.getByRole('heading', { name, exact: true })).toBeVisible();
  }
});

test('a parameter drag undoes, and a double-click resets it', async ({ app }) => {
  await openDeep(app);
  const before = await readName(app);
  await dragSlider(app, app.locator('#param-clip'), 0.6);
  await expect(fileName(app)).not.toHaveText(before);
  await undo(app);
  await expect(fileName(app)).toHaveText(before);

  const stretch = app.locator('#param-stretch');
  await dragSlider(app, stretch, 0.5);
  await expect(stretch).not.toHaveValue('0');
  await stretch.dblclick();
  await expect(stretch).toHaveValue('0');
});

test('layers can be added up to three and removed', async ({ app }) => {
  await openDeep(app);
  const before = await readName(app);
  const add = app.getByRole('button', { name: 'Add layer' });
  await add.click();
  await expect(fileName(app)).not.toHaveText(before);
  await add.click();
  await add.click();
  await expect(add).toBeDisabled();
  const remove = app.getByRole('button', { name: /^Remove layer/ });
  await expect(remove).toHaveCount(3);
  await remove.first().click();
  await expect(remove).toHaveCount(2);
});

test('a layer slider keeps its element while dragged', async ({ app }) => {
  await openDeep(app);
  await app.getByRole('button', { name: 'Add layer' }).click();
  const slider = app.locator('#layer-0-level');
  await expect(slider).toBeVisible();
  const element = (await slider.elementHandle())!;
  const before = await readName(app);
  await dragSlider(app, slider, 0.9);
  await expect(fileName(app)).not.toHaveText(before);
  expect(
    await element.evaluate((el) => el.isConnected && el === document.getElementById(el.id)),
  ).toBe(true);
});

test('a drag paints harmonics as one undo step', async ({ app }) => {
  await openDeep(app);
  await expect(bars(app)).toHaveCount(32);
  const box = await harmonicsBox(app);
  const before = await readName(app);
  const at = (bar: number) => box.x + (box.width * (bar + 0.5)) / 32;
  await app.mouse.move(at(4), box.y + 20);
  await app.mouse.down();
  await app.mouse.move(at(12), box.y + box.height * 0.5, { steps: 3 });
  await app.mouse.up();
  await expect(pins(app)).toHaveCount(9);
  await expect(fileName(app)).not.toHaveText(before);
  await undo(app);
  await expect(pins(app)).toHaveCount(0);
  await expect(fileName(app)).toHaveText(before);
  await app.keyboard.press('Meta+Shift+z');
  await expect(pins(app)).toHaveCount(9);
});

test('a click pins a harmonic and a double-click releases it', async ({ app }) => {
  await openDeep(app);
  const box = await harmonicsBox(app);
  const x = box.x + (box.width * 20.5) / 32;
  const y = box.y + box.height * 0.3;
  const before = await readName(app);
  await app.mouse.click(x, y);
  await expect(pins(app)).toHaveCount(1);
  await expect(fileName(app)).not.toHaveText(before);
  // Past the app's double-click window, so the next pair is a double-click of its own.
  await app.waitForTimeout(500);
  await app.mouse.dblclick(x, y);
  await expect(pins(app)).toHaveCount(0);
  await expect(fileName(app)).toHaveText(before);
  await app.keyboard.press('Meta+z');
  await expect(pins(app)).toHaveCount(1);
  await app.keyboard.press('Meta+z');
  await app.keyboard.press('Meta+z');
  await expect(pins(app)).toHaveCount(0);
  await expect(fileName(app)).toHaveText(before);
});

test('harmonics work from the keyboard', async ({ app }) => {
  await openDeep(app);
  await bars(app).first().focus();
  await app.keyboard.press('ArrowRight');
  await expect(bars(app).nth(1)).toBeFocused();
  await app.keyboard.press('ArrowUp');
  await expect(pins(app)).toHaveCount(1);
  await app.keyboard.press('Delete');
  await expect(pins(app)).toHaveCount(0);
  await app.keyboard.press('ArrowUp');
  const release = app.getByRole('button', { name: 'Release all' });
  await release.click();
  await expect(pins(app)).toHaveCount(0);
  await expect(release).toBeDisabled();
});

test('the display stays in view while scrolled and fills its box', async ({ app }) => {
  await openDeep(app);
  await harmonicsBox(app);
  expect(await app.evaluate(() => scrollY)).toBeGreaterThan(0);
  const top = await app.locator('.display').evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(top)).toBeLessThanOrEqual(10);
  await expect
    .poll(() =>
      app.evaluate(() => {
        const box = (query: string) => document.querySelector(query)!.getBoundingClientRect();
        const canvas = box('.display-canvas canvas');
        const host = box('.display-canvas');
        return Math.max(Math.abs(canvas.width - host.width), Math.abs(canvas.height - host.height));
      }),
    )
    .toBeLessThanOrEqual(3);
});

test('a lock survives a reload', async ({ app }) => {
  await openDeep(app);
  await app.getByRole('button', { name: 'Lock Drive', exact: true }).click();
  await waitForSave(app);
  await reload(app);
  await expect(app.getByRole('button', { name: 'Lock Drive', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(app.getByRole('heading', { name: 'Layers' })).toBeVisible();
});
