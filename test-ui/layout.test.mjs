// Tests de mise en page dans la vraie fenêtre (Electron) : chaque écran doit occuper la place disponible
// et s'y adapter en continu, sans débordement, de la petite fenêtre au très grand écran.
// Lancement : npm run test:layout (sous Linux sans écran : xvfb-run -a npm run test:layout).
// Il faut l'interface construite (npm run build) et le binaire d'Electron (node node_modules/electron/install.js).

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { openLantern, resizeWindow } from './harness.mjs';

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

for (const theme of ['dark', 'light'])
  describe(`mise en page adaptative (${theme})`, { timeout: 240_000 }, () => {
    let lantern;
    const results = {};

    before(async () => {
      // Langue déjà choisie : pas de fenêtre de choix au premier lancement.
      lantern = await openLantern({ language: 'en', theme });
      const { app, win } = lantern;

      for (const [width, height] of WIDTHS) {
        await resizeWindow(app, width, height);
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

    after(() => lantern?.close());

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
