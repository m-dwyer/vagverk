import type { Locator, Page } from '@playwright/test';
import { TIPS } from '../src/ui/tips.ts';
import { centre, choose, expect, fileName, setSlider, test } from './support.ts';

const tip = (page: Page) => page.locator('#tip');

/** Scrolls first and lets the scroll pass, as a scroll hides a tip. */
async function rest(page: Page, target: Locator) {
  await centre(target);
  await page.waitForTimeout(100);
  await target.hover();
}

async function untipped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const controls = document.querySelectorAll(
      'input[type="range"], [role="slider"], select, .segmented .option, input[type="checkbox"]',
    );
    return [...controls]
      .filter((control) => !control.closest('[data-tip]'))
      .map((control) => control.id || control.querySelector('input')?.id || control.outerHTML);
  });
}

test('a resting mouse shows a tip, and a press hides it for the whole drag', async ({ app }) => {
  const slider = app.locator('#macro-dirt');
  await rest(app, slider);
  await expect(tip(app)).toHaveText(TIPS.dirt);
  await expect(tip(app)).toBeVisible();
  const box = (await slider.boundingBox())!;
  await app.mouse.down();
  await expect(tip(app)).toBeHidden();
  await app.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 8 });
  await app.waitForTimeout(700);
  await expect(tip(app)).toBeHidden();
  await app.mouse.up();
});

test('keyboard focus shows a tip and Escape hides it', async ({ app }) => {
  await app.locator('#macro-bright').focus();
  await app.keyboard.press('Tab');
  await expect(app.locator('#macro-dirt')).toBeFocused();
  await expect(tip(app)).toBeVisible();
  await expect(tip(app)).toHaveText(TIPS.dirt);
  await app.keyboard.press('Escape');
  await expect(tip(app)).toBeHidden();
});

test('a tip shows inside the Presets dialog', async ({ app }) => {
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await rest(app, app.getByRole('button', { name: 'Import file' }));
  await expect(tip(app)).toBeVisible();
  await expect(tip(app)).toHaveText(TIPS['preset-import']);
});

test('Hits has its own tips for Play and the amounts', async ({ app }) => {
  await choose(app, 'mode-hits');
  await rest(app, app.getByRole('button', { name: 'Play', exact: true }));
  await expect(tip(app)).toHaveText(TIPS['play-hit']);
  await rest(app, app.locator('label[for="amount-wild"]'));
  await expect(tip(app)).toHaveText(TIPS['wild-hit']);
});

test('the description is added and removed, keeping the one already there', async ({ app }) => {
  const key = app.locator('#pitch-key');
  await rest(app, key);
  await expect(key).toHaveAttribute('aria-describedby', 'pitch-help tip');
  await app.mouse.move(0, 0);
  await expect(key).toHaveAttribute('aria-describedby', 'pitch-help');
});

test('no element has a title, and every control has a tip', async ({ app }) => {
  const check = async () => {
    await expect(app.locator('[title]')).toHaveCount(0);
    expect(await untipped(app)).toEqual([]);
  };
  await setSlider(app, 'macro-motion', 0.6);
  await setSlider(app, 'macro-thick', 0.6);
  await choose(app, 'fx-on');
  await choose(app, 'export-custom');
  await choose(app, 'source-own');
  await expect(app.locator('#own-formula-examples')).toBeAttached();
  await check();
  await app.keyboard.press('m');
  await app.getByRole('button', { name: 'Add layer' }).click();
  await expect(app.locator('#layer-0-level')).toBeVisible();
  await check();
  await choose(app, 'mode-hits');
  await app.getByRole('button', { name: 'Make a kit' }).click();
  await expect(app.locator('.tile')).toHaveCount(8, { timeout: 30_000 });
  await check();
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await expect(app.locator('[title]')).toHaveCount(0);
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('a tip stays inside the window', async ({ app }) => {
    for (const name of ['Look', 'Undo']) {
      await app.mouse.move(0, 0);
      await app.getByRole('button', { name, exact: true }).hover();
      await expect(tip(app)).toBeVisible();
      const box = (await tip(app).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(8);
      expect(box.x + box.width).toBeLessThanOrEqual(352);
    }
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test('holding a label shows its tip, and a tap works without one', async ({ app }) => {
    const label = app.locator('label[for="macro-dirt"]');
    await centre(label);
    await app.waitForTimeout(100);
    const box = (await label.boundingBox())!;
    const session = await app.context().newCDPSession(app);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await expect(tip(app)).toBeVisible();
    await expect(tip(app)).toHaveText(TIPS.dirt);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(tip(app)).toBeVisible();

    const before = await fileName(app).innerText();
    await app.getByRole('button', { name: 'Randomise', exact: true }).tap();
    await expect(fileName(app)).not.toHaveText(before);
    await app.waitForTimeout(700);
    await expect(tip(app)).toBeHidden();
  });
});
