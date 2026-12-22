// Thème de l'interface : défaut selon l'installation, choix enregistré, contrastes des deux styles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { initInterface, saveTheme, themeView } from '../src/server/settings.mjs';

const require = createRequire(import.meta.url);
const themes = require('../src/server/theme.cjs');
const css = fs.readFileSync(path.resolve(import.meta.dirname, '../src/client/styles.css'), 'utf-8');

describe('thème au lancement', () => {
  const saved = process.env.LANTERN_SETTINGS_DIR;
  let tmp;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-theme-'));
    process.env.LANTERN_SETTINGS_DIR = tmp;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.LANTERN_SETTINGS_DIR;
    else process.env.LANTERN_SETTINGS_DIR = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const settings = () => JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf-8'));

  it('suit Windows dans une nouvelle installation, et la langue reste à choisir', async () => {
    assert.equal(themes.savedTheme(), 'system');
    await initInterface();
    assert.equal(settings().theme, 'system');
    assert.equal(settings().language, null);
    // Second lancement : les fichiers sont là, le thème ne change pas.
    await initInterface();
    assert.deepEqual(await themeView(), { theme: 'system' });
  });

  it('reste sombre dans une installation d’avant la 0.16, sans toucher aux autres réglages', async () => {
    fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ language: 'en', autoUpdate: false }));
    assert.equal(themes.savedTheme(), 'dark');
    await initInterface();
    assert.deepEqual(settings(), { language: 'en', autoUpdate: false, theme: 'dark', closeToTray: true });
  });

  it('reconnaît aussi une ancienne installation à son fichier affichage.json', async () => {
    fs.writeFileSync(path.join(tmp, 'affichage.json'), '{}');
    await initInterface();
    assert.equal(settings().theme, 'dark');
    assert.equal(settings().language, 'fr');
  });

  it('enregistre le thème choisi, prévient l’application et refuse un thème inconnu', async () => {
    const seen = [];
    const stop = themes.onThemeChange((theme) => seen.push(theme));
    try {
      assert.deepEqual(await saveTheme('light'), { theme: 'light' });
      await assert.rejects(saveTheme('sepia'), { status: 400 });
    } finally {
      stop();
    }
    assert.deepEqual(seen, ['light']);
    assert.equal(settings().theme, 'light');
  });
});

describe('couleurs des thèmes', () => {
  /** Couleurs « --nom: #rrggbb » du bloc qui commence par `selector`. */
  const colorsOf = (selector) => {
    const start = css.indexOf(`\n${selector}`);
    assert.ok(start >= 0, selector);
    const block = css.slice(css.indexOf('{', start), css.indexOf('}', start));
    return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6});/g)].map((m) => [m[1], m[2]]));
  };
  const dark = colorsOf(':root,');
  const palettes = { dark, light: { ...dark, ...colorsOf(":root[data-theme='light']") } };

  const luminance = (hex) => {
    const full = hex.length === 4 ? hex.replace(/[0-9a-f]/g, '$&$&') : hex;
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(full.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  for (const [name, colors] of Object.entries(palettes)) {
    it(`${name} : textes lisibles sur tous les fonds (contraste AA, 4,5)`, () => {
      const low = [];
      const check = (text, background) => {
        const ratio = contrast(colors[text], colors[background]);
        if (ratio < 4.5) low.push(`${text} sur ${background} : ${ratio.toFixed(2)}`);
      };
      for (const background of ['bg', 'panel', 'panel-2'])
        for (const text of ['text', 'muted', 'accent', 'teal', 'danger-text', 'direction', 'dialogue'])
          check(text, background);
      check('on-accent', 'accent');
      assert.deepEqual(low, []);
    });

    it(`${name} : le fond des fenêtres est celui de l’interface`, () => {
      const { background, text, muted, accent } = themes.WINDOW_COLORS[name];
      assert.deepEqual([background, text, muted, accent], [colors.bg, colors.text, colors.muted, colors.accent]);
    });
  }
});
