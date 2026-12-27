import type { Page } from '@playwright/test';
import { midiToHz } from '../src/model/pitch.ts';
import { FACTORY_PRESETS } from '../src/model/styles.ts';
import {
  autoPlayOff,
  choose,
  chooseKind,
  expect,
  measure,
  pickTarget,
  readout,
  setSlider,
  test,
} from './support.ts';

test.use({ tap: true });

const NOTE = 48_000 / 734;

/** How far the level at the note stands above the loudest of the other frequencies, in dB. */
async function above(page: Page, note: number[], others: number[]): Promise<number> {
  const { levels } = await measure(page, [...note, ...others]);
  return Math.max(...levels.slice(0, note.length)) - Math.max(...levels.slice(note.length));
}

async function startTable(page: Page) {
  await pickTarget(page, 'tonverk');
  await chooseKind(page, 'wavetable');
  await setSlider(page, 'macro-motion', 1);
  await expect(readout(page)).toContainText('of 64', { timeout: 30_000 });
  // The playing table is rendered in a worker, with nothing on the page to show it is ready.
  await page.waitForTimeout(2500);
}

test('the played note has the period of the file', async ({ app }) => {
  await app.locator('.play').click();
  await expect.poll(() => above(app, [NOTE], [NOTE * 0.5, NOTE * 1.5])).toBeGreaterThan(20);
});

test('a key an octave up has no energy at the lower note', async ({ app }) => {
  await app.selectOption('#pitch-octave', '4');
  const note = 48_000 / 367;
  await app.keyboard.down('a');
  await expect.poll(() => above(app, [note], [note * 0.5, note * 1.5])).toBeGreaterThan(20);
  await app.keyboard.up('a');
  await app.keyboard.down('k');
  const even = [2, 4, 6, 8].map((n) => note * n);
  await expect.poll(() => above(app, even, [note, note * 3])).toBeGreaterThan(30);
  await app.keyboard.up('k');
});

test('stop is silent', async ({ app }) => {
  const play = app.locator('.play');
  await play.click();
  await expect.poll(async () => (await measure(app)).peak).toBeGreaterThan(0.01);
  await play.click();
  await expect.poll(async () => (await measure(app)).peak).toBeLessThan(0.001);
});

test('the two ends of a table sound different', async ({ app }) => {
  await app.locator('.play').click();
  await startTable(app);
  const brightness = async (position: number) => {
    await setSlider(app, 'position', position);
    await app.waitForTimeout(800);
    return (await measure(app, [], { fundamental: NOTE, size: 8192 })).brightness;
  };
  const start = await brightness(0);
  const end = await brightness(1);
  expect(Math.abs(end - start)).toBeGreaterThan(1);
});

test('Hoover as a wavetable changes its tone while scanning', async ({ app }) => {
  const { recipe } = FACTORY_PRESETS.find((preset) => preset.name === 'Hoover')!;
  const note = midiToHz(recipe.midi);
  const harmonics = Array.from({ length: 24 }, (_, i) => note * (i + 1));
  await autoPlayOff(app);
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await app.getByRole('button', { name: /^Hoover/ }).click();
  await chooseKind(app, 'wavetable');
  await expect(app.locator('#scan-slow')).toBeChecked();
  await app.locator('.play').click();
  await expect(readout(app)).toContainText('of 64', { timeout: 30_000 });
  await app.waitForTimeout(2500);

  /** The harmonics at unit energy, so that only the tone counts. */
  const tone = async () => {
    const { levels } = await measure(app, harmonics, { size: 8192 });
    const amounts = levels.map((db) => 10 ** (db / 20));
    const norm = Math.hypot(...amounts);
    return amounts.map((amount) => amount / norm);
  };
  const first = await tone();
  await expect
    .poll(async () => 1 - (await tone()).reduce((sum, amount, i) => sum + amount * first[i]!, 0), {
      intervals: [300],
      timeout: 20_000,
    })
    .toBeGreaterThan(0.02);
});

test('the sound stays bright while scanning', async ({ app }) => {
  await app.locator('.play').click();
  await startTable(app);
  await choose(app, 'scan-fast');
  for (let i = 0; i < 6; i++) {
    await app.waitForTimeout(170);
    const { brightness } = await measure(app, [], { fundamental: NOTE, size: 8192 });
    expect(brightness).toBeGreaterThan(15);
  }
});

test('a key an octave up plays the table an octave up', async ({ app }) => {
  await startTable(app);
  await app.keyboard.down('k');
  const even = [2, 4, 6, 8].map((n) => NOTE * n);
  await expect.poll(() => above(app, even, [NOTE, NOTE * 3])).toBeGreaterThan(30);
  await app.keyboard.up('k');
});
