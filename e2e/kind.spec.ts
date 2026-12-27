import type { Page } from '@playwright/test';
import { FORMS } from '../src/ui/look.ts';
import {
  choose,
  chooseKind,
  dragSlider,
  expect,
  exportGap,
  fileName,
  overflow,
  readName,
  test,
  undo,
} from './support.ts';

async function expectControls(page: Page, ids: string[], shown: boolean) {
  for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toHaveCount(shown ? 1 : 0);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

for (const mode of ['instant', 'deep'] as const) {
  test(`each choice shows its own controls in ${mode}`, async ({ app }) => {
    if (mode === 'deep') await app.keyboard.press('m');
    const deep = mode === 'deep' ? 1 : 0;

    await expectControls(app, ['macro-motion', 'macro-thick', 'view-wave', 'position'], false);
    await expect(heading(app, 'Movement')).toHaveCount(0);
    await expect(heading(app, 'Stack')).toHaveCount(0);

    await chooseKind(app, 'wavetable');
    await expectControls(app, ['macro-motion', 'view-table', 'edit-end', 'position'], true);
    await expectControls(app, ['macro-thick', 'stack-chord', 'stack-seconds'], false);
    await expect(heading(app, 'Movement')).toHaveCount(deep);
    await expect(heading(app, 'Stack')).toHaveCount(0);

    await chooseKind(app, 'single');
    await chooseKind(app, 'loop');
    await expectControls(app, ['macro-motion', 'macro-thick', 'view-loop', 'stack-chord'], true);
    await expect(heading(app, 'Movement')).toHaveCount(0);
    await expect(heading(app, 'Stack')).toHaveCount(deep);
  });
}

test('Wavetable and back gives the first file name', async ({ app }) => {
  const name = await readName(app);
  await chooseKind(app, 'wavetable');
  await expect(fileName(app)).not.toHaveText(name);
  await chooseKind(app, 'single');
  await expect(fileName(app)).toHaveText(name);
});

test('each switch is one undo step', async ({ app }) => {
  await chooseKind(app, 'wavetable');
  await chooseKind(app, 'loop');
  await undo(app);
  await expect(app.locator('#kind-wavetable')).toBeChecked();
  await undo(app);
  await expect(app.locator('#kind-single')).toBeChecked();
  await expect(app.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('dragging Motion to the far left stays a wavetable', async ({ app }) => {
  await chooseKind(app, 'wavetable');
  await dragSlider(app, app.locator('#macro-motion'), 0);
  await expect(app.locator('#macro-motion')).toHaveValue('0.01');
  await expect(app.locator('#kind-wavetable')).toBeChecked();
});

test('New gives a plain saw, and Undo brings the sound back', async ({ app }) => {
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await app.getByRole('button', { name: /^Hoover/ }).click();
  await expect(app.locator('#kind-loop')).toBeChecked();
  const name = await readName(app);
  await app.getByRole('button', { name: 'New', exact: true }).click();
  await expect(app.locator('#kind-single')).toBeChecked();
  await expect(app.locator('#source-saw')).toBeChecked();
  await expect(fileName(app)).toHaveText(/_saw-\w+_sc_[0-9A-F]{4}\.wav$/);
  await expect(app.locator('.preset-name')).toHaveCount(0);
  await undo(app);
  await expect(fileName(app)).toHaveText(name);
});

test('playing a new wavetable moves through it', async ({ app }) => {
  await chooseKind(app, 'wavetable');
  await expect(app.locator('.display-canvas')).toHaveAttribute('aria-label', /^Wavetable:/, {
    timeout: 30_000,
  });
  await app.locator('.play').click();
  await expect.poll(() => app.locator('#position').inputValue()).not.toBe('0');
});

/** The space between the file name and the transport, negative when they overlap. */
async function nameGap(page: Page): Promise<number> {
  return page.evaluate(() => {
    scrollTo(0, 0);
    const top = document.querySelector('.transport')!.getBoundingClientRect().top;
    return top - document.querySelector('.file-name')!.getBoundingClientRect().bottom;
  });
}

test.describe('on a 1280 by 800 screen', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Export and the file name stay in view', async ({ app }) => {
    for (const form of FORMS) {
      await choose(app, `look-style-${form.id}`);
      await chooseKind(app, 'single');
      await expect.poll(() => exportGap(app), form.id).toBeGreaterThanOrEqual(0);
      for (const kind of ['wavetable', 'loop'] as const) {
        await chooseKind(app, kind);
        await expect.poll(() => nameGap(app), `${form.id} ${kind}`).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('the choice and the header fit', async ({ app }) => {
    for (const kind of ['single', 'wavetable', 'loop'] as const) {
      await chooseKind(app, kind);
      await expect.poll(() => overflow(app), kind).toBeLessThanOrEqual(0);
    }
  });
});
