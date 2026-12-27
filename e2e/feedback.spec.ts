import type { Locator, Page } from '@playwright/test';
import {
  autoPlayOff,
  choose,
  download,
  expect,
  exportButton,
  exportGap,
  fileName,
  measure,
  overflow,
  pickTarget,
  readName,
  reload,
  scrollSettled,
  test,
  waitForSave,
} from './support.ts';

const play = (page: Page) => page.locator('.play');
const notice = (page: Page) => page.locator('main .notice-body');
const peak = async (page: Page) => (await measure(page, [], { size: 2048 })).peak;
const scrolled = (page: Page) => page.evaluate(() => scrollY);
// For what a scroll ends in, as a busy machine can take seconds to draw a frame.
const SCROLL = { timeout: 60_000 };

/** Whether the element is wholly between the top of the window and the transport. */
async function clear(locator: Locator): Promise<boolean> {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const transport = document.querySelector('.transport')!.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= transport.top;
  });
}

test('after a click, Space plays and does not press the control again', async ({ app }) => {
  await autoPlayOff(app);
  await app.getByRole('button', { name: 'Randomise', exact: true }).click();
  const name = await readName(app);
  await app.keyboard.press('Space');
  await expect(play(app)).toHaveText('Stop');
  await expect(fileName(app)).toHaveText(name);
  await app.keyboard.press('Space');
  await app.locator('label[for="style-drone"]').click();
  await app.keyboard.press('Space');
  await expect(play(app)).toHaveText('Stop');
});

test('after Tab, Space still works the focused control', async ({ app }) => {
  await app.locator('#macro-bright').click();
  await app.locator('#lock-source').focus();
  await app.keyboard.press('Shift+Tab');
  await app.keyboard.press('Tab');
  await expect(app.locator('#lock-source')).toBeFocused();
  await app.keyboard.press('Space');
  await expect(app.locator('#lock-source')).toBeChecked();
  await expect(play(app)).toHaveText('Play');
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 384, height: 780 },
]) {
  test.describe(`at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport });

    test('a notice is in the window, above the transport', async ({ app }) => {
      await app.goto('/#s=1.nonsense');
      await expect(notice(app)).toBeInViewport({ ratio: 1 });
      expect(await clear(notice(app))).toBe(true);
      await app.waitForTimeout(6000);
      await notice(app).getByRole('button', { name: 'Dismiss' }).click();
      await expect(notice(app)).toHaveCount(0);
    });
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1280, height: 900 },
  { width: 1440, height: 900 },
]) {
  test.describe(`a kit at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport });

    test('comes into view with its first tile', async ({ app }) => {
      test.slow();
      await choose(app, 'mode-hits');
      await app.keyboard.press('b');
      const tiles = app.locator('.kit .tile');
      await expect(tiles).toHaveCount(8, { timeout: 30_000 });
      // On the larger window the kit may fit with no scroll, and then focus stays.
      if (viewport.width === 1280) {
        await expect(app.getByRole('heading', { name: 'Kit' })).toBeFocused();
      }
      const both = async () =>
        (await clear(app.getByRole('heading', { name: 'Kit' }))) && (await clear(tiles.first()));
      await expect.poll(both, SCROLL).toBe(true);
      await scrollSettled(app);
      expect(await both()).toBe(true);
    });
  });
}

test.describe('on a 1280 by 800 screen', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('V brings the variations into view, and making more does not scroll', async ({ app }) => {
    test.slow();
    await app.keyboard.press('v');
    const tiles = app.locator('.variations .tile');
    await expect(tiles).toHaveCount(12, { timeout: 30_000 });
    await expect(app.getByRole('heading', { name: 'Variations' })).toBeFocused();
    await expect.poll(() => clear(tiles.first()), SCROLL).toBe(true);
    await scrollSettled(app);
    expect(await clear(tiles.first())).toBe(true);
    const at = await scrolled(app);
    await app.getByRole('button', { name: 'Make 12 more' }).click();
    await expect(tiles).toHaveCount(12, { timeout: 30_000 });
    await scrollSettled(app);
    expect(await scrolled(app)).toBe(at);
  });

  test('an export shows the name and the steps until the target changes', async ({ app }) => {
    test.slow();
    await pickTarget(app, 'tonverk');
    await expect(app.locator('details.setup summary')).toHaveText('How to load it on your Tonverk');
    const file = await download(app, exportButton(app));
    const done = app.locator('.exported');
    await expect(done).toContainText(`Downloaded ${file.name}.`);
    await expect(app.getByRole('heading', { name: 'Load it on your Tonverk' })).toBeVisible();
    await expect(app.locator('.setup')).toHaveCount(1);
    await expect(notice(app)).toHaveCount(0);
    await expect.poll(() => clear(done), SCROLL).toBe(true);
    await scrollSettled(app);
    expect(await clear(done)).toBe(true);
    await pickTarget(app, 'digitakt2');
    await expect(done).toHaveText('');
  });

  test('the keyboard is low and Export stays clear', async ({ app }) => {
    const box = (await app.locator('.keyboard').boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(44);
    expect(await exportGap(app)).toBeGreaterThanOrEqual(0);
  });

  test('Deep opens at its first section, and the links move and mark', async ({ app }) => {
    test.slow();
    await app.keyboard.press('m');
    const layers = app.getByRole('heading', { name: 'Layers' });
    await expect(layers).toBeInViewport(SCROLL);
    await scrollSettled(app);
    await expect(layers).toBeInViewport();
    const links = app.getByRole('navigation', { name: 'Sections' });
    const harmonics = links.getByRole('button', { name: 'Harmonics' });
    await harmonics.click();
    await expect(app.getByRole('heading', { name: 'Harmonics' })).toBeFocused();
    await expect(harmonics).toHaveAttribute('aria-current', 'true');
    await scrollSettled(app);
    await links.getByRole('button', { name: 'Main' }).click();
    await expect.poll(() => scrolled(app), SCROLL).toBe(0);
    await scrollSettled(app);
    expect(await scrolled(app)).toBe(0);
    await links.getByRole('button', { name: 'Layers' }).click();
    // Away from the top first, so that leaving Deep has something to undo.
    await expect.poll(() => scrolled(app), SCROLL).toBeGreaterThan(0);
    await scrollSettled(app);
    await app.keyboard.press('m');
    await expect.poll(() => scrolled(app), SCROLL).toBe(0);
    await scrollSettled(app);
    expect(await scrolled(app)).toBe(0);
  });

  test('a reload in Deep does not scroll', async ({ app }) => {
    test.slow();
    await app.keyboard.press('m');
    await scrollSettled(app);
    await app.evaluate(() => scrollTo(0, 0));
    await waitForSave(app);
    await reload(app);
    await scrollSettled(app);
    expect(await scrolled(app)).toBe(0);
  });
});

test.describe('Auto-play', () => {
  test.use({ tap: true });

  /** Sounds for a moment and then stops by itself, with Play unchanged. */
  async function sounds(page: Page) {
    await expect.poll(() => peak(page), { intervals: [50] }).toBeGreaterThan(0.01);
    await expect(play(page)).toHaveText('Play');
    await expect.poll(() => peak(page)).toBeLessThan(0.001);
  }

  test('a style, a preset and Randomise sound for a moment', async ({ app }) => {
    expect(await peak(app)).toBeLessThan(0.001);
    await app.locator('label[for="style-sub"]').click();
    await sounds(app);
    await app.getByRole('button', { name: 'Randomise', exact: true }).click();
    await sounds(app);
    await app.getByRole('button', { name: 'Presets', exact: true }).click();
    await app.getByRole('button', { name: /^Chord Shell/ }).click();
    await sounds(app);
  });

  test('it is silent when off, and for a link', async ({ app }) => {
    await app.goto('/#s=1.nonsense');
    await app.waitForTimeout(300);
    expect(await peak(app)).toBeLessThan(0.001);
    await notice(app).getByRole('button', { name: 'Dismiss' }).click();
    await autoPlayOff(app);
    await app.locator('label[for="style-sub"]').click();
    await app.getByRole('button', { name: 'Randomise', exact: true }).click();
    await app.waitForTimeout(300);
    expect(await peak(app)).toBeLessThan(0.001);
  });
});

test('Play has the accent until a sound has been started by hand', async ({ app }) => {
  await expect(play(app)).toHaveClass(/play-new/);
  await play(app).click();
  await play(app).click();
  await expect(play(app)).not.toHaveClass(/play-new/);
  await waitForSave(app);
  await reload(app);
  await expect(play(app)).not.toHaveClass(/play-new/);
});

test.describe('at 360 wide', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('nothing scrolls sideways', async ({ app }) => {
    await expect.poll(() => overflow(app)).toBeLessThanOrEqual(0);
    await app.keyboard.press('m');
    await expect(app.getByRole('navigation', { name: 'Sections' })).toBeVisible();
    await expect.poll(() => overflow(app)).toBeLessThanOrEqual(0);
  });
});
