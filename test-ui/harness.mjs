// Lantern dans sa vraie fenêtre (Electron), avec des réglages et un livre d'essai jetables.
// Il faut l'interface construite (npm run build) et le binaire d'Electron (node node_modules/electron/install.js).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { _electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = createRequire(import.meta.url)('electron');

/** Texte d'un livre d'essai : quelques chapitres de paragraphes assez longs pour remplir l'écran. */
const BOOK_TEXT = Array.from(
  { length: 4 },
  (_, c) =>
    `Chapter ${c + 1}\n\n` +
    Array.from(
      { length: 10 },
      (_, p) =>
        `Paragraph ${p + 1}. ` +
        'The lantern swung in the wind while the night grew colder over the harbour. '.repeat(4),
    ).join('\n\n'),
).join('\n\n');

/**
 * Lance Lantern avec `settings` (contenu de settings.json, ou null pour une nouvelle installation) et ouvre un livre
 * d'essai. Renvoie l'application, sa fenêtre, les dossiers employés et la fonction qui ferme et efface tout.
 */
export async function openLantern(settings) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-ui-'));
  const settingsDir = path.join(dir, 'settings');
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(settingsDir);
  if (settings) fs.writeFileSync(path.join(settingsDir, 'settings.json'), JSON.stringify(settings));
  const app = await _electron.launch({
    executablePath: electronPath,
    // Dossier d'Electron propre à l'essai : plusieurs fichiers de tests peuvent ouvrir Lantern en même temps.
    args: [root, '--no-sandbox', `--user-data-dir=${path.join(dir, 'electron')}`],
    cwd: root,
    env: {
      ...process.env,
      LANTERN_SETTINGS_DIR: settingsDir,
      LANTERN_DATA_DIR: dataDir,
      LANTERN_DOCUMENTS_DIR: path.join(dir, 'documents'),
      WOLFGANG_PROXA_DIR: path.join(dir, 'wolfgang-proxa'),
    },
  });
  const close = async () => {
    // Déjà fermée par l'essai : il ne reste que les dossiers à effacer.
    await app.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    // La première fenêtre est celle du démarrage ; l'interface arrive ensuite, servie en http.
    let win;
    for (let i = 0; i < 60 && !win; i += 1) {
      win = app.windows().find((w) => w.url().startsWith('http'));
      if (!win) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(win, "la fenêtre de Lantern ne s'est pas ouverte");
    await win.waitForSelector('.settings-button');
    const status = await win.evaluate(async (text) => {
      const res = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Layout test', author: 'Lantern', details: {}, text, language: 'en' }),
      });
      return res.status;
    }, BOOK_TEXT);
    assert.equal(status, 200, "le livre d'essai n'a pas été créé");
    await win.reload();
    await win.waitForSelector('.tabs .tab');
    // La fenêtre principale ne s'affiche qu'une fois prête (ready-to-show), parfois après le chargement de la page.
    let visible = false;
    for (let i = 0; i < 100 && !visible; i += 1) {
      visible = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.getSize()[0] > 500),
      );
      if (!visible) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(visible, "la fenêtre de Lantern n'est pas affichée");
    return { app, win, dataDir, settingsDir, close };
  } catch (err) {
    await close().catch(() => {});
    throw err;
  }
}

/** Taille du contenu de la fenêtre principale. */
export const resizeWindow = (app, width, height) =>
  app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.isVisible() && w.getSize()[0] > 500);
      window.unmaximize();
      window.setContentSize(size[0], size[1]);
    },
    [width, height],
  );
