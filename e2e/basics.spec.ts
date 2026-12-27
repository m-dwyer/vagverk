import { unzipSync } from 'fflate';
import {
  choose,
  download,
  dragSlider,
  expect,
  fileName,
  readName,
  readout,
  reload,
  test,
  undo,
  waitForSave,
} from './support.ts';

test('loads with a named single wave', async ({ app }) => {
  await expect(fileName(app)).toHaveText(/^C3-m36_\w+-\w+_sc_[0-9A-F]{4}\.wav$/);
  await expect(readout(app)).toContainText('MIDI 36');
  await expect(readout(app)).toContainText('734 samples');
});

test('a whole slider drag is one undo step', async ({ app }) => {
  const before = await readName(app);
  const undoButton = app.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoButton).toBeDisabled();
  await dragSlider(app, app.locator('#macro-dirt'), 0.8);
  await expect(fileName(app)).not.toHaveText(before);
  const after = await readName(app);
  await undo(app);
  await expect(fileName(app)).toHaveText(before);
  await expect(undoButton).toBeDisabled();
  await app.keyboard.press('Meta+Shift+z');
  await expect(fileName(app)).toHaveText(after);
});

test('each style changes the sound', async ({ app }) => {
  for (const style of ['sub', 'metallic', 'industrial']) {
    const before = await readName(app);
    await choose(app, `style-${style}`);
    await expect(fileName(app)).not.toHaveText(before);
  }
});

test('randomise changes the sound', async ({ app }) => {
  const before = await readName(app);
  await app.getByRole('button', { name: 'Randomise' }).click();
  await expect(fileName(app)).not.toHaveText(before);
});

test('the play button toggles', async ({ app }) => {
  const play = app.locator('.play');
  await play.click();
  await expect(play).toHaveText('Stop');
  await play.click();
  await expect(play).toHaveText('Play');
});

test('a key change renames the file', async ({ app }) => {
  await app.selectOption('#pitch-key', '7');
  await app.selectOption('#pitch-octave', '4');
  await expect(readout(app)).toContainText('MIDI 55');
  await expect(fileName(app)).toHaveText(/^G4-m55_/);
});

test('a preset can be saved, deleted, restored and survives a reload', async ({ app }) => {
  await app.keyboard.press('Meta+s');
  await expect(app.locator('#save-name')).not.toHaveValue('');
  await app.locator('#save-name').fill('My test');
  await app.locator('#save-tags').fill('techno, Dub');
  await app.keyboard.press('Enter');
  await expect(app.locator('.preset-name')).toHaveText('My test');

  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  const rows = app.locator('.preset-row');
  await expect(rows).toHaveCount(1);
  await app.getByRole('button', { name: 'Delete My test' }).click();
  await expect(rows).toHaveCount(0);
  await app.locator('dialog[open]').getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(1);
  await app.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();

  const name = await readName(app);
  await waitForSave(app);
  await reload(app);
  await expect(fileName(app)).toHaveText(name);
  await expect(app.locator('.preset-name')).toHaveText('My test');
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await expect(rows).toHaveCount(1);
});

test('a factory preset loads and saved presets export as a WAV pack', async ({ app }) => {
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  await app.getByRole('button', { name: /^Chord Shell/ }).click();
  await expect(app.locator('.preset-name')).toHaveText('Chord Shell');
  await app.keyboard.press('Meta+s');
  await expect(app.locator('#save-name')).toBeVisible();
  await app.keyboard.press('Enter');
  await expect(app.locator('#save-name')).toBeHidden();
  await app.getByRole('button', { name: 'Presets', exact: true }).click();
  const pack = await download(app, app.getByRole('button', { name: 'Export WAV pack' }));
  expect(pack.name).toBe('vagverk-pack_presets_1.zip');
  const entries = Object.keys(unzipSync(pack.bytes));
  expect(entries).toContain('vagverk-presets.json');
  expect(entries.filter((entry) => entry.endsWith('.wav'))).toHaveLength(1);
});
