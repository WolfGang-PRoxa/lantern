// Tests de la fenêtre dans la vraie application (Electron) : emplacement à l'ouverture, zone de notification, raccourcis
// clavier, texte en attente enregistré avant de quitter. Lancement : voir layout.test.mjs.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { openLantern, resizeWindow } from './harness.mjs';

const BASE = { language: 'en', theme: 'dark' };

/** Appelle une méthode sans argument de la fenêtre principale. */
const callWindow = (app, method) =>
  app.evaluate(({ BrowserWindow }, name) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('http'));
    return window[name]();
  }, method);

/** Appuie sur une touche comme au clavier : `keyboard.press` de Playwright n'atteint pas le processus principal. */
const press = (app, keyCode, modifiers = []) =>
  app.evaluate(
    ({ BrowserWindow }, input) => {
      const { webContents } = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('http'));
      webContents.sendInputEvent({ type: 'keyDown', ...input });
      webContents.sendInputEvent({ type: 'keyUp', ...input });
    },
    { keyCode, modifiers },
  );

async function until(check, message) {
  for (let i = 0; i < 50; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(message);
}

describe('fenêtre personnalisée', () => {
  const bounds = { x: 60, y: 40, width: 900, height: 620 };
  let lantern;
  before(async () => {
    lantern = await openLantern({ ...BASE, closeToTray: true, window: { mode: 'custom', bounds } });
  });
  after(() => lantern?.close());
  const saved = () => JSON.parse(fs.readFileSync(path.join(lantern.settingsDir, 'settings.json'), 'utf-8'));

  test("s'ouvre à l'emplacement choisi", async () => {
    assert.deepEqual(await callWindow(lantern.app, 'getBounds'), bounds);
  });

  test('Ctrl+W la garde dans la zone de notification, et elle revient à son emplacement', async () => {
    await callWindow(lantern.app, 'center');
    await press(lantern.app, 'w', ['control']);
    await until(async () => !(await callWindow(lantern.app, 'isVisible')), 'la fenêtre est restée affichée');
    // Second lancement de Lantern : même effet qu'un clic sur l'icône.
    await lantern.app.evaluate(({ app }) => void app.emit('second-instance'));
    await until(() => callWindow(lantern.app, 'isVisible'), "la fenêtre n'est pas revenue");
    assert.deepEqual(await callWindow(lantern.app, 'getBounds'), bounds);
  });

  test('le zoom suit Ctrl+=, Ctrl+- et Ctrl+0', async () => {
    const zoom = () =>
      lantern.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().startsWith('http'))
          .webContents.getZoomLevel(),
      );
    await press(lantern.app, '=', ['control']);
    await press(lantern.app, '=', ['control']);
    await until(async () => (await zoom()) === 1, "l'interface n'a pas grandi");
    await press(lantern.app, '-', ['control']);
    await until(async () => (await zoom()) === 0.5, "l'interface n'a pas rétréci");
    await press(lantern.app, '0', ['control']);
    await until(async () => (await zoom()) === 0, "la taille n'est pas revenue");
  });

  test("Ctrl+, ouvre les paramètres puis revient, F1 montre l'aide, aussi depuis le mode lecture", async () => {
    const { win } = lantern;
    await win.click('.tabs .tab >> nth=1');
    await win.keyboard.press('Control+,');
    await win.waitForSelector('.settings-cards');
    await win.keyboard.press('Control+,');
    await win.waitForSelector('.settings-cards', { state: 'detached' });
    assert.equal(await win.locator('.tabs .tab').nth(1).getAttribute('class'), 'tab active');

    await win.click('.read-button');
    await win.waitForSelector('.reading-mode');
    await win.keyboard.press('F1');
    await win.waitForSelector('.shortcut-list');
    await until(
      () =>
        win.evaluate(() => {
          const { top, bottom } = document.querySelector('.shortcut-list').getBoundingClientRect();
          return top >= 0 && bottom <= window.innerHeight;
        }),
      "la liste des raccourcis n'est pas à l'écran",
    );
  });

  test("les raccourcis attendent la fermeture d'une fenêtre de dialogue", async () => {
    const { win } = lantern;
    await win.keyboard.press('Control+,');
    await win.click('.license-badge');
    await win.waitForSelector('.dialog-backdrop');
    await win.keyboard.press('Control+,');
    await win.keyboard.press('F1');
    assert.equal(await win.locator('.settings-cards').count(), 0);
    await win.keyboard.press('Escape');
    await win.waitForSelector('.dialog-backdrop', { state: 'detached' });
  });

  test('le cadre des paramètres se déplace, se redimensionne et enregistre', async () => {
    const { app, win } = lantern;
    await resizeWindow(app, 1400, 860);
    await win.keyboard.press('Control+,');
    const frame = win.locator('.window-frame-box');
    await frame.focus();
    await win.keyboard.press('ArrowRight');
    await until(() => saved().window.bounds.x === bounds.x + 10, 'la flèche ne déplace pas la fenêtre');
    await win.keyboard.press('Alt+Shift+ArrowLeft');
    await until(() => saved().window.bounds.width === bounds.width - 50, 'Alt et flèche ne changent pas la taille');

    // Souris : le coin en bas à droite agrandit sans déplacer.
    await frame.scrollIntoViewIfNeeded();
    const before = saved().window.bounds;
    const corner = await win.locator('.window-frame-handle.se').boundingBox();
    const [x, y] = [corner.x + corner.width / 2, corner.y + corner.height / 2];
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x + 15, y + 10, { steps: 3 });
    await win.mouse.up();
    await until(() => saved().window.bounds.width > before.width, 'le coin ne change pas la taille');
    assert.equal(saved().window.bounds.x, before.x);
    assert.equal(saved().window.bounds.y, before.y);

    const width = win.locator('.window-field input').first();
    await width.fill('700');
    await width.press('Enter');
    await until(() => saved().window.bounds.width === 700, 'la largeur tapée est perdue');

    await win.click('.window-mode >> nth=0');
    await until(() => saved().window.mode === 'maximized', "le choix « Large window » n'est pas enregistré");
    assert.equal(await frame.count(), 0);
    assert.equal(saved().window.bounds.width, 700);
  });
});

describe('fenêtre qui quitte Lantern', () => {
  test('le texte tapé juste avant Ctrl+W est enregistré, puis Lantern se ferme', async () => {
    const lantern = await openLantern({ ...BASE, closeToTray: false });
    try {
      const { app, win, dataDir } = lantern;
      const { width, height } = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
      const size = await callWindow(app, 'getBounds');
      // Grande fenêtre par défaut ; sans gestionnaire de fenêtres (xvfb), elle garde sa taille centrée.
      assert.ok(size.width >= Math.min(1440, width) && size.height >= Math.min(900, height), JSON.stringify(size));

      await win.click('.tabs .tab >> nth=0');
      const editor = win.locator('textarea').first();
      await editor.focus();
      await win.keyboard.press('Control+End');
      await win.keyboard.type('Last words before closing.');
      const closed = app.waitForEvent('close', { timeout: 20_000 });
      await press(app, 'w', ['control']);
      await closed;
      const files = fs.readdirSync(dataDir, { recursive: true }).map((file) => path.join(dataDir, String(file)));
      assert.ok(
        files.some(
          (f) => fs.statSync(f).isFile() && fs.readFileSync(f, 'utf-8').includes('Last words before closing.'),
        ),
        'le texte tapé a disparu',
      );
    } finally {
      await lantern.close();
    }
  });
});
