import { fileStem } from '../src/export/naming.ts';
import { shotStem } from '../src/export/shot.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot } from '../src/model/shot.ts';
import { NO_STACK } from '../src/model/stack.ts';
import { makeTable, NO_TABLE } from '../src/model/table.ts';
import type { SharePayload } from '../src/state/share.ts';
import { encodeShare } from '../src/state/share.ts';
import { choose, chooseKind, expect, fileName, readName, test, undo } from './support.ts';

const recipe = makeRecipe({ source: 'pulse', midi: 43, params: { drive: 0.4 } });
const sound: SharePayload = {
  name: 'Dark stab 03',
  style: 'stab',
  recipe,
  table: NO_TABLE,
  stack: NO_STACK,
};

test('a link with a wavetable turns Scan on without playing', async ({ app }) => {
  await chooseKind(app, 'wavetable');
  await choose(app, 'scan-off');
  await app.goto(`/#s=${encodeShare({ ...sound, table: makeTable({ motion: 0.8 }) })}`);
  await expect(app.locator('main .notice')).toHaveText('Opened "Dark stab 03".');
  await expect(app.locator('#scan-slow')).toBeChecked();
  await expect(app.locator('.play')).not.toHaveText('Stop');
});

test('a link opens on top of the session and undo goes back', async ({ app }) => {
  const before = await readName(app);
  await app.goto(`/#s=${encodeShare(sound)}`);
  await expect(app.locator('main .notice')).toHaveText('Opened "Dark stab 03".');
  await expect(fileName(app)).toHaveText(`${fileStem(recipe)}.wav`);
  await expect(app.locator('.preset-name')).toHaveText('Dark stab 03');
  expect(new URL(app.url()).hash).toBe('');
  await undo(app);
  await expect(fileName(app)).toHaveText(before);
});

test('a copied link opens the same sound elsewhere', async ({ app, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const before = await readName(app);
  await app.keyboard.press('r');
  await expect(fileName(app)).not.toHaveText(before);
  const name = await readName(app);
  await app.getByRole('button', { name: 'Copy link' }).click();
  await expect(app.locator('main .notice')).toHaveText('Link copied.');
  const url = await app.evaluate(() => navigator.clipboard.readText());

  // A new context has no saved session, so only the link can give the name.
  const other = await browser.newContext();
  const page = await other.newPage();
  await page.goto(url);
  await expect(fileName(page)).toHaveText(name, { timeout: 45_000 });
  expect(new URL(page.url()).hash).toBe('');
  await other.close();
});

test('a refused copy leaves the link in the address bar', async ({ app }) => {
  await app.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('refused')) },
    });
  });
  await app.getByRole('button', { name: 'Copy link' }).click();
  await expect(app.locator('main .notice [role="alert"]')).toHaveText(
    "Couldn't copy. The link is in the address bar.",
  );
  expect(new URL(app.url()).hash).toMatch(/^#s=1\./);
});

test('a bad link changes nothing', async ({ app }) => {
  const before = await readName(app);
  await app.goto('/#s=1.nonsense');
  await expect(app.locator('main .notice [role="alert"]')).toHaveText(
    "That link doesn't hold a sound.",
  );
  await expect(fileName(app)).toHaveText(before);
});

test('a hit link opens Hits', async ({ app }) => {
  const shot = makeShot({ kind: 'snare', midi: 50 });
  await app.goto(`/#s=${encodeShare({ ...sound, name: 'Grit 01', shot })}`);
  await expect(app.locator('#mode-hits')).toBeChecked();
  await expect(app.locator('main .notice')).toHaveText('Opened "Grit 01".');
  await expect(fileName(app)).toHaveText(`${shotStem(shot, recipe)}.wav`);
});
