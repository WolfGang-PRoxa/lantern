// Fenêtre de l'application : emplacement à l'ouverture, effet de la fermeture, touches et raccourcis Windows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { initInterface, saveWindowSettings, windowSettings } from '../src/server/settings.mjs';

const require = createRequire(import.meta.url);
const { centeredBounds, customBounds, normalizePlacement } = require('../src/server/placement.cjs');
const { windowShortcutFor } = require('../src/desktop/keys.cjs');
const { createShortcut, shortcutFile } = require('../src/desktop/shortcuts.cjs');

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-window-'));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MAIN = { x: 0, y: 0, width: 1920, height: 1040 };
const LEFT = { x: -1280, y: 0, width: 1280, height: 984 };
const BOUNDS = { x: -1200, y: 40, width: 1000, height: 700 };

describe('emplacement de la fenêtre', () => {
  it('s’ouvre agrandie sans réglage ou avec un réglage illisible', () => {
    for (const value of [undefined, null, 'x', {}, { mode: 'custom' }, { mode: 'custom', bounds: { x: 1, y: 2 } }])
      assert.equal(customBounds(value, [MAIN]), null);
    assert.deepEqual(normalizePlacement({ mode: 'plein', bounds: { ...BOUNDS, width: NaN } }), {
      mode: 'maximized',
      bounds: null,
    });
  });

  it('reprend l’emplacement choisi, en pixels entiers et au moins à la taille minimale', () => {
    assert.deepEqual(customBounds({ mode: 'custom', bounds: BOUNDS }, [MAIN, LEFT]), BOUNDS);
    assert.deepEqual(customBounds({ mode: 'custom', bounds: { x: 10.4, y: 20.6, width: 10, height: 10 } }, [MAIN]), {
      x: 10,
      y: 21,
      width: 640,
      height: 480,
    });
  });

  it('garde l’emplacement en mode « Grande fenêtre » sans l’utiliser', () => {
    assert.equal(customBounds({ mode: 'maximized', bounds: BOUNDS }, [MAIN, LEFT]), null);
  });

  it('s’ouvre agrandie quand l’écran choisi n’est plus branché', () => {
    assert.equal(customBounds({ mode: 'custom', bounds: BOUNDS }, [MAIN]), null);
    // Un bord hors de l'écran reste permis.
    const partly = { x: 1200, y: 100, width: 1000, height: 700 };
    assert.deepEqual(customBounds({ mode: 'custom', bounds: partly }, [MAIN]), partly);
  });

  it('se centre sur l’écran principal, sans le dépasser', () => {
    assert.deepEqual(centeredBounds(MAIN), { x: 240, y: 70, width: 1440, height: 900 });
    assert.deepEqual(centeredBounds({ x: 0, y: 30, width: 1280, height: 690 }), {
      x: 0,
      y: 30,
      width: 1280,
      height: 690,
    });
  });
});

describe('réglages de la fenêtre', () => {
  const saved = process.env.LANTERN_SETTINGS_DIR;
  beforeEach(() => {
    process.env.LANTERN_SETTINGS_DIR = tmp;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.LANTERN_SETTINGS_DIR;
    else process.env.LANTERN_SETTINGS_DIR = saved;
  });
  const file = () => path.join(tmp, 'settings.json');

  it('ferme Lantern avec sa fenêtre dans une nouvelle installation', async () => {
    await initInterface();
    await initInterface();
    assert.deepEqual(await windowSettings(), { mode: 'maximized', bounds: null, closeToTray: false });
  });

  it('garde Lantern en arrière-plan dans une installation existante', async () => {
    fs.writeFileSync(file(), JSON.stringify({ language: 'fr', theme: 'system' }));
    await initInterface();
    assert.equal((await windowSettings()).closeToTray, true);
  });

  it('enregistre chaque réglage sans toucher aux autres, et ignore une valeur invalide', async () => {
    fs.writeFileSync(file(), JSON.stringify({ language: 'fr', theme: 'light', closeToTray: true }));
    await saveWindowSettings({ mode: 'custom', bounds: BOUNDS });
    await saveWindowSettings({ closeToTray: false });
    await saveWindowSettings({ mode: 'plein', bounds: { x: 'a' }, closeToTray: 'oui' });
    assert.deepEqual(await windowSettings(), { mode: 'custom', bounds: BOUNDS, closeToTray: false });
    const data = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    assert.equal(data.theme, 'light');
    assert.equal(data.language, 'fr');
  });
});

describe('touches de la fenêtre', () => {
  const press = (key, more) =>
    windowShortcutFor({ type: 'keyDown', key, code: '', control: true, alt: false, meta: false, ...more });

  it('reconnaît Ctrl+W et le zoom, en AZERTY comme en QWERTY', () => {
    assert.equal(press('w'), 'close');
    assert.equal(press('W'), 'close');
    assert.equal(press('='), 'zoomIn');
    assert.equal(press('+'), 'zoomIn');
    assert.equal(press('-'), 'zoomOut');
    assert.equal(press('0'), 'zoomReset');
    assert.equal(press('à', { code: 'Digit0' }), 'zoomReset');
  });

  it('laisse les autres touches à la page', () => {
    assert.equal(press('w', { control: false }), null);
    assert.equal(press('=', { alt: true }), null);
    assert.equal(press('w', { type: 'keyUp' }), null);
    assert.equal(press('-', { code: 'Digit6' }), 'zoomOut');
    assert.equal(press('f'), null);
    assert.equal(press(','), null);
  });
});

describe('raccourcis Windows', () => {
  const target = 'C:\\Programs\\Lantern\\Lantern.exe';
  const run = (current, ok = true) => {
    const written = [];
    const shell = {
      readShortcutLink: () => {
        if (!current) throw new Error('illisible');
        return { target: current };
      },
      writeShortcutLink: (...args) => {
        written.push(args);
        return ok;
      },
    };
    return { result: createShortcut('desktop', { folder: () => tmp, shell, target }), written };
  };

  it('crée le raccourci vers Lantern', () => {
    const { result, written } = run(null);
    assert.equal(result, 'created');
    assert.equal(
      written[0][0],
      shortcutFile('desktop', () => tmp),
    );
    assert.equal(written[0][2].target, target);
    assert.equal(run(null, false).result, 'failed');
  });

  it('répare celui de Lantern, et conserve celui d’un autre programme', () => {
    fs.writeFileSync(path.join(tmp, 'Lantern.lnk'), '');
    assert.equal(run('D:\\Ancien\\Lantern.exe').result, 'created');
    const other = path.join(tmp, 'autre.exe');
    fs.writeFileSync(other, '');
    for (const current of [other, null]) {
      const { result, written } = run(current);
      assert.equal(result, 'taken');
      assert.equal(written.length, 0);
    }
  });
});
