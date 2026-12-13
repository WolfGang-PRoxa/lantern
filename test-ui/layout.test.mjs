// Tests de mise en page dans la vraie fenêtre (Electron) : chaque écran doit occuper la place disponible
// et s'y adapter en continu, sans débordement, de la petite fenêtre au très grand écran.
// Lancement : npm run test:layout (sous Linux sans écran : xvfb-run -a npm run test:layout).
// Il faut l'interface construite (npm run build) et le binaire d'Electron (node node_modules/electron/install.js).

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { _electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = createRequire(import.meta.url)('electron');

/** Fenêtres essayées : petite fenêtre, petit portable, écran courant, grand écran 1440p. */
const WIDTHS = [
  [960, 640],
  [1100, 760],
  [1600, 900],
  [2560, 1400],
];
/** Écrans : onglet à ouvrir (index dans la barre, ou null pour les paramètres) et élément racine. */
const VIEWS = {
  settings: { tab: null, root: '.settings' },
  edit: { tab: 0, root: '.reader' },
  storyboard: { tab: 1, root: '.storyboard' },
  bible: { tab: 2, root: '.bible' },
};
/** Colonnes qui doivent s'élargir avec la fenêtre (pas de largeur figée). */
const FLUID_COLUMNS = { edit: ['.chapters', '.scenes-pane'], bible: ['.bible-list'] };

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

/** Mesures prises dans la page, pour l'écran affiché. */
function measure({ rootSelector, fluid }) {
  const view = document.querySelector(rootSelector);
  const viewRect = view.getBoundingClientRect();
  const style = getComputedStyle(view);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  let contentRight = viewRect.left;
  for (const el of view.querySelectorAll('*')) {
    if (!visible(el)) continue;
    contentRight = Math.max(contentRight, el.getBoundingClientRect().right);
  }
  const scrollers = [document.documentElement, view, ...view.querySelectorAll('*')].filter((el) => {
    const overflow = getComputedStyle(el).overflowX;
    return (el === document.documentElement || overflow === 'auto' || overflow === 'scroll') && visible(el);
  });
  return {
    innerWidth,
    pageScrollWidth: document.documentElement.scrollWidth,
    viewLeft: viewRect.left + parseFloat(style.paddingLeft || '0'),
    viewRight: viewRect.right - parseFloat(style.paddingRight || '0'),
    contentRight,
    horizontalScroll: scrollers
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`),
    cards: [...document.querySelectorAll('.settings-card')].filter(visible).map((el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), width: Math.round(r.width) };
    }),
    fluid: Object.fromEntries(
      fluid.map((selector) => {
        const el = document.querySelector(selector);
        return [selector, el && visible(el) ? el.getBoundingClientRect().width : null];
      }),
    ),
  };
}

describe('mise en page adaptative', { timeout: 240_000 }, () => {
  let app;
  let win;
  let dir;
  const results = {};

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-layout-'));
    const settingsDir = path.join(dir, 'settings');
    fs.mkdirSync(settingsDir);
    // Langue déjà choisie : pas de fenêtre de choix au premier lancement.
    fs.writeFileSync(path.join(settingsDir, 'settings.json'), JSON.stringify({ language: 'en' }));
    app = await _electron.launch({
      executablePath: electronPath,
      args: [root, '--no-sandbox'],
      cwd: root,
      env: {
        ...process.env,
        LANTERN_SETTINGS_DIR: settingsDir,
        LANTERN_DATA_DIR: path.join(dir, 'data'),
        LANTERN_DOCUMENTS_DIR: path.join(dir, 'documents'),
        WOLFGANG_PROXA_DIR: path.join(dir, 'wolfgang-proxa'),
      },
    });
    // La première fenêtre est celle du démarrage ; l'interface arrive ensuite, servie en http.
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

    for (const [width, height] of WIDTHS) {
      await app.evaluate(
        ({ BrowserWindow }, size) => {
          const window = BrowserWindow.getAllWindows().find((w) => w.isVisible() && w.getSize()[0] > 500);
          window.unmaximize();
          window.setContentSize(size[0], size[1]);
        },
        [width, height],
      );
      for (const [name, view] of Object.entries(VIEWS)) {
        if (view.tab === null) await win.click('.settings-button');
        else await win.click(`.tabs .tab >> nth=${view.tab}`);
        await win.waitForSelector(view.root);
        await win.waitForTimeout(600);
        results[`${name}@${width}`] = await win.evaluate(measure, {
          rootSelector: view.root,
          fluid: FLUID_COLUMNS[name] || [],
        });
      }
    }
  });

  after(async () => {
    await app?.close();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  for (const name of Object.keys(VIEWS))
    for (const [width] of WIDTHS) {
      const key = `${name}@${width}`;

      test(`${key} : rien ne dépasse, pas de défilement horizontal`, () => {
        const m = results[key];
        assert.ok(m.pageScrollWidth <= m.innerWidth, `page de ${m.pageScrollWidth} px pour ${m.innerWidth} px`);
        assert.deepEqual(m.horizontalScroll, []);
      });

      test(`${key} : le contenu occupe toute la largeur`, () => {
        const m = results[key];
        const available = m.viewRight - m.viewLeft;
        const unused = m.viewRight - m.contentRight;
        assert.ok(
          unused <= Math.max(48, available * 0.03),
          `${Math.round(unused)} px vides à droite sur ${Math.round(available)} px`,
        );
      });
    }

  test('paramètres : cartes de largeur lisible, plus de colonnes sur grand écran', () => {
    const columns = (m) => new Set(m.cards.map((card) => card.left)).size;
    for (const [width] of WIDTHS) {
      const m = results[`settings@${width}`];
      assert.ok(m.cards.length >= 5, `${m.cards.length} cartes à ${width} px`);
      for (const card of m.cards)
        assert.ok(card.width >= 360 && card.width <= 960, `carte de ${card.width} px à ${width} px`);
    }
    const counts = WIDTHS.map(([width]) => columns(results[`settings@${width}`]));
    assert.ok(counts.at(-1) > counts[0], `colonnes : ${counts.join(' → ')}`);
    assert.ok(counts.at(-1) >= 3, `seulement ${counts.at(-1)} colonnes à 2560 px`);
  });

  for (const [name, selectors] of Object.entries(FLUID_COLUMNS))
    for (const selector of selectors)
      test(`${name} : ${selector} s'élargit avec la fenêtre`, () => {
        // Une colonne masquée dans une petite fenêtre (volet des scènes) est ignorée à cette taille.
        const widths = WIDTHS.map(([width]) => results[`${name}@${width}`].fluid[selector]).filter((w) => w != null);
        const message = `largeurs : ${widths.map(Math.round).join(' → ')}`;
        assert.ok(widths.length >= 2, message);
        for (let i = 1; i < widths.length; i += 1) assert.ok(widths[i] >= widths[i - 1], message);
        assert.ok(widths.at(-1) >= widths[0] * 1.3, message);
      });
});
