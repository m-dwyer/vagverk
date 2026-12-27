import { choose, expect, fileName, readName, reload, test, undo, waitForSave } from './support.ts';

test.describe('with storage blocked', () => {
  test.use({ blockStorage: true });

  test('says so, and a failed save keeps redo', async ({ app }) => {
    const notice = app.locator('main .notice');
    const failed = "Couldn't save in this browser. Export your presets to keep them.";
    const alert = notice.getByRole('alert');
    await expect(alert).toHaveText(failed);
    // A failure stays until it is dismissed.
    await app.waitForTimeout(6000);
    await expect(alert).toHaveText(failed);
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toHaveText('');
    const redo = app.getByRole('button', { name: 'Redo', exact: true });
    await choose(app, 'style-drone');
    await undo(app);
    await expect(redo).toBeEnabled();
    await app.keyboard.press('Meta+s');
    await app.locator('#save-name').press('End');
    await app.locator('#save-name').pressSequentially('zz');
    await app.keyboard.press('Enter');
    await expect(alert).toHaveText(failed);
    await expect(redo).toBeEnabled();
  });
});

test('a session from an older version loads', async ({ app }) => {
  const name = await readName(app);
  await waitForSave(app);
  await app.evaluate(() => {
    const key = 'vagverk.session.v1';
    const session = JSON.parse(localStorage.getItem(key)!);
    delete session.mode;
    delete session.doc.locks;
    delete session.doc.recipe.layers;
    delete session.doc.recipe.pins;
    for (const id of ['bend', 'sync', 'clip', 'stretch', 'formant', 'formantFreq']) {
      delete session.doc.recipe.params[id];
    }
    localStorage.setItem(key, JSON.stringify(session));
  });
  await reload(app);
  await expect(fileName(app)).toHaveText(name);
});
