import type { Page } from '@playwright/test';
import {
  autoPlayOff,
  choose,
  chooseKind,
  expect,
  readout,
  reload,
  setSlider,
  test,
} from './support.ts';

/** Where the playhead dot is, as a percentage of the display's width, or null when not found. */
async function playhead(page: Page): Promise<number | null> {
  const png = (await page.locator('.display-canvas').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue('--screen-text')
      .trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    let count = 0;
    // The harmonic bars below the wave are left out.
    for (let y = 0; y < canvas.height * 0.72; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const at = (y * canvas.width + x) * 4;
        if (
          Math.abs(pixels[at]! - r!) < 4 &&
          Math.abs(pixels[at + 1]! - g!) < 4 &&
          Math.abs(pixels[at + 2]! - b!) < 4
        ) {
          sum += x;
          count++;
        }
      }
    }
    return count > 20 ? (sum / count / canvas.width) * 100 : null;
  }, png);
}

test('the playhead crosses the whole display', async ({ app }) => {
  await app.locator('.play').click();
  let furthest = 0;
  await expect
    .poll(
      async () => {
        furthest = Math.max(furthest, (await playhead(app)) ?? 0);
        return furthest;
      },
      { intervals: [100], timeout: 60_000 },
    )
    .toBeGreaterThan(90);
});

/** A screenshot taken once the display has stopped changing. */
async function settled(page: Page): Promise<string> {
  const display = page.locator('.display-canvas');
  let last = '';
  await expect
    .poll(
      async () => {
        const next = (await display.screenshot()).toString('base64');
        const same = next === last;
        last = next;
        return same;
      },
      { intervals: [700], timeout: 40_000 },
    )
    .toBe(true);
  return last;
}

/** The share of pixels that differ between two screenshots. */
async function difference(page: Page, a: string, b: string): Promise<number> {
  return page.evaluate(
    async (shots) => {
      const [first, second] = await Promise.all(
        shots.map(async (data) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        }),
      );
      if (first!.length !== second!.length) return 1;
      let changed = 0;
      for (let at = 0; at < first!.length; at += 4) {
        const delta = [0, 1, 2].map((c) => Math.abs(first![at + c]! - second![at + c]!));
        if (Math.max(...delta) > 8) changed++;
      }
      return changed / (first!.length / 4);
    },
    [a, b],
  );
}

/** Loads Hoover, waits for its loop and shows the table. */
async function hooverTable(page: Page) {
  const display = page.locator('.display-canvas');
  await autoPlayOff(page);
  await page.getByRole('button', { name: 'Presets', exact: true }).click();
  await page.getByRole('button', { name: /^Hoover/ }).click();
  await expect(readout(page)).toContainText('s loop');
  await choose(page, 'view-loop');
  await expect(display).toHaveAttribute('aria-label', /^Loop:/, { timeout: 30_000 });
  await choose(page, 'view-table');
  await expect(display).toHaveAttribute('aria-label', /^Wavetable:/);
}

test('the table view follows a moving loop while it sounds', async ({ app }) => {
  await hooverTable(app);
  let last = await settled(app);
  await app.locator('.play').click();
  for (let change = 0; change < 4; change++) {
    await expect
      .poll(
        async () => {
          const next = (await app.locator('.display-canvas').screenshot()).toString('base64');
          const changed = next !== last;
          last = next;
          return changed;
        },
        { intervals: [300], timeout: 40_000 },
      )
      .toBe(true);
  }
  await app.locator('.play').click();
  await settled(app);
});

test('with reduced motion the table view stays still while a loop sounds', async ({ app }) => {
  await app.emulateMedia({ reducedMotion: 'reduce' });
  await reload(app);
  await hooverTable(app);
  const before = await settled(app);
  await app.locator('.play').click();
  await expect(app.locator('.play')).toHaveText('Stop');
  for (let look = 0; look < 3; look++) {
    await app.waitForTimeout(700);
    expect(await difference(app, before, await settled(app))).toBeLessThan(0.005);
  }
});

test.describe('after a lost graphics context', () => {
  test.use({ ignoreConsole: /context (was )?(lost|restored)|CONTEXT_LOST/i });

  test('all three views look as they did', async ({ app }) => {
    await chooseKind(app, 'loop');
    await setSlider(app, 'macro-motion', 0.8);
    await setSlider(app, 'macro-thick', 0.5);
    await expect(app.locator('#view-loop')).toBeChecked();
    const views = ['table', 'wave', 'loop'] as const;
    const before: string[] = [];
    for (const view of views) {
      await choose(app, `view-${view}`);
      before.push(await settled(app));
    }
    await app.locator('.display-canvas canvas').evaluate(async (element) => {
      const canvas = element as HTMLCanvasElement;
      const extension = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
      const restored = new Promise((resolve) => {
        canvas.addEventListener('webglcontextrestored', resolve, { once: true });
      });
      extension.loseContext();
      setTimeout(() => extension.restoreContext(), 300);
      await restored;
    });
    for (const [i, view] of views.entries()) {
      await choose(app, `view-${view}`);
      expect(await difference(app, before[i]!, await settled(app)), view).toBeLessThan(0.005);
    }
  });
});

test('fast scanning in the wave view leaves the page answering', async ({ app }) => {
  await app.locator('.play').click();
  await chooseKind(app, 'wavetable');
  await setSlider(app, 'macro-motion', 1);
  await expect(readout(app)).toContainText('of 64', { timeout: 30_000 });
  await choose(app, 'scan-fast');
  await choose(app, 'view-wave');
  const start = Date.now();
  while (Date.now() - start < 15_000) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answered = await Promise.race([
      app.evaluate(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 2000);
      }),
    ]);
    clearTimeout(timer);
    expect(answered, `no answer after ${Date.now() - start} ms`).toBe(true);
    await app.waitForTimeout(100);
  }
});
