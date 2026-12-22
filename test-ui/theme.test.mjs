// Tests du thème de l'interface dans la vraie fenêtre (Electron) : choix dans les paramètres, suivi du mode du système,
// textes lisibles dans le thème clair, mode lecture inchangé. Lancement : voir layout.test.mjs.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { openLantern, resizeWindow } from './harness.mjs';

const THEME_SELECT = '.setting-select >> nth=1';

/** Textes affichés dont le contraste avec leur fond est sous le niveau AA (4,5, ou 3 pour les grands textes). */
function lowContrast() {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const luminance = (color) => {
    const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const low = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    const text = walker.currentNode.data.trim();
    // Réglages désactivés (estompés exprès) et boutons posés sur les images : hors du test.
    if (!text || el.closest('option, textarea, .disabled, :disabled, .img') || !el.checkVisibility()) continue;
    const ancestors = [];
    for (let e = el; e; e = e.parentElement) ancestors.unshift(getComputedStyle(e));
    const background = ancestors.reduce((under, s) => over(rgba(s.backgroundColor), under), [255, 255, 255]);
    const style = ancestors.at(-1);
    // Calque derrière la zone de saisie : son texte est transparent.
    if (rgba(style.color)[3] === 0) continue;
    const [a, b] = [luminance(over(rgba(style.color), background)), luminance(background)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5))
      low.add(`${ratio.toFixed(2)} ${el.tagName}.${el.className} « ${text.slice(0, 30)} »`);
  }
  return [...low];
}

describe("thème de l'interface", { timeout: 120_000 }, () => {
  let lantern;
  before(async () => {
    // Installation d'avant la 0.16 : pas de thème enregistré.
    lantern = await openLantern({ language: 'en' });
    await resizeWindow(lantern.app, 1600, 900);
  });
  after(() => lantern?.close());

  const shown = async () => ({
    page: await lantern.win.evaluate(() => document.documentElement.dataset.theme),
    source: await lantern.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource),
    saved: JSON.parse(fs.readFileSync(path.join(lantern.settingsDir, 'settings.json'), 'utf-8')).theme,
  });
  const choose = async (theme) => {
    await lantern.win.click('.settings-button');
    const saved = lantern.win.waitForResponse((r) => r.url().endsWith('/api/theme') && r.request().method() === 'PUT');
    await lantern.win.selectOption(THEME_SELECT, theme);
    await saved;
  };
  /** Couleurs du mode lecture : elles ne dépendent pas du thème de l'interface. */
  const readingColors = async () => {
    const { win } = lantern;
    await win.click('.read-button');
    await win.waitForSelector('.reading-mode');
    const colors = await win.evaluate(() =>
      [...document.querySelectorAll('.reading-mode, .reading-mode *')].map((el) => {
        const s = getComputedStyle(el);
        return `${el.tagName} ${s.color} ${s.backgroundColor} ${s.borderColor} ${s.colorScheme}`;
      }),
    );
    await win.reload();
    await win.waitForSelector('.tabs .tab');
    return colors;
  };

  test('une installation existante reste sombre ; Clair change la page, la fenêtre et le réglage', async () => {
    assert.deepEqual(await shown(), { page: 'dark', source: 'dark', saved: 'dark' });
    const before = await readingColors();
    await choose('light');
    assert.deepEqual(await shown(), { page: 'light', source: 'light', saved: 'light' });
    assert.deepEqual(await readingColors(), before);
  });

  test('thème clair : tous les textes affichés sont lisibles', async () => {
    const { win } = lantern;
    const low = {};
    const check = async (name) => {
      const found = await win.evaluate(lowContrast);
      if (found.length) low[name] = found;
    };
    await win.click('.settings-button');
    await win.waitForSelector('.settings-card');
    await check('settings');
    for (const [index, [name, selector]] of Object.entries([
      ['edit', '.reader'],
      ['storyboard', '.storyboard'],
      ['bible', '.bible'],
    ])) {
      await win.click(`.tabs .tab >> nth=${index}`);
      await win.waitForSelector(selector);
      await check(name);
    }
    await win.click('.add-book');
    await win.waitForSelector('.dialog');
    await check('new book');
    await win.reload();
    await win.waitForSelector('.tabs .tab');
    assert.deepEqual(low, {});
  });

  test('menus déroulants : liste arrondie de la largeur de la case, flèche à distance du bord', async () => {
    const { win } = lantern;
    await win.click('.settings-button');
    const select = win.locator(THEME_SELECT);
    await select.click();
    const open = await select.evaluate((el) => {
      const picker = getComputedStyle(el, '::picker(select)');
      const arrow = getComputedStyle(el, '::picker-icon');
      const box = el.getBoundingClientRect();
      const option = el.options[0].getBoundingClientRect();
      return {
        open: el.matches(':open'),
        radius: parseFloat(picker.borderRadius),
        width: parseFloat(picker.width) - box.width,
        arrowRight: parseFloat(arrow.right),
        inside: option.left > box.left && option.right < box.right && option.top >= box.bottom,
      };
    });
    assert.deepEqual(open, { open: true, radius: 10, width: 0, arrowRight: 13, inside: true });
    await win.keyboard.press('Escape');
    assert.equal(await select.evaluate((el) => el.matches(':open')), false);
  });

  test('menu déroulant dans une fenêtre de dialogue : Échap ferme la liste, puis la fenêtre', async () => {
    const { win } = lantern;
    await win.click('.license-badge');
    await win.click('.dialog select');
    await win.keyboard.press('Escape');
    assert.equal(await win.locator('.dialog select').evaluate((el) => el.matches(':open')), false);
    await win.keyboard.press('Escape');
    await win.waitForSelector('.dialog', { state: 'detached' });
  });

  test('Selon Windows : la page suit le mode du système sans relancer', async () => {
    const { win } = lantern;
    const followed = (theme) => win.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
    await choose('system');
    assert.equal((await shown()).source, 'system');
    await win.emulateMedia({ colorScheme: 'dark' });
    await followed('dark');
    await win.emulateMedia({ colorScheme: 'light' });
    await followed('light');
    // Un thème choisi l'emporte sur le mode du système.
    await choose('dark');
    assert.equal((await shown()).page, 'dark');
  });
});
