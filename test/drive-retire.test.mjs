// Lantern 0.13 : fin des réglages « Avec un dossier Google Drive » et « Aucune ». Les livres d'un dossier Google Drive
// sont recopiés dans le dossier des données (l'ancienne version du PC mise de côté), le dossier Drive n'est pas touché.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { setDataDir, setDataRoot } from '../src/server/paths.mjs';
import { retireDriveMode, syncView, dismissNotice } from '../src/server/sync.mjs';

const savedSettingsDir = process.env.LANTERN_SETTINGS_DIR;
let tmp;
let settingsDir;
let data;
let drive;

const writeSettings = async (s) => {
  await fs.mkdir(settingsDir, { recursive: true });
  await fs.writeFile(path.join(settingsDir, 'settings.json'), JSON.stringify(s));
};
const readSettingsFile = () => fs.readFile(path.join(settingsDir, 'settings.json'), 'utf-8').then(JSON.parse);
const put = async (file, text) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
};

describe('fin du mode Google Drive (0.13)', () => {
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-drive-'));
    settingsDir = path.join(tmp, 'reglages');
    process.env.LANTERN_SETTINGS_DIR = settingsDir;
    data = path.join(tmp, 'donnees');
    drive = path.join(tmp, 'Mon Drive', 'Lantern');
    await fs.mkdir(path.join(data, 'books'), { recursive: true });
    setDataDir(data);
    setDataRoot(data);
    dismissNotice();
  });
  afterEach(async () => {
    if (savedSettingsDir === undefined) delete process.env.LANTERN_SETTINGS_DIR;
    else process.env.LANTERN_SETTINGS_DIR = savedSettingsDir;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('recopie les livres du dossier Drive, met de côté ceux du PC et passe au service', async () => {
    await put(path.join(drive, 'books', 'livre', 'book.json'), '{"title":"Livre"}');
    await put(path.join(drive, 'books', 'livre', 'texte.md'), 'version Drive');
    await put(path.join(drive, 'books', 'autre', 'book.json'), '{}');
    await put(path.join(data, 'books', 'livre', 'book.json'), '{"title":"Livre"}');
    await put(path.join(data, 'books', 'livre', 'texte.md'), 'ancienne version du PC');
    await writeSettings({ syncMode: 'drive', driveFolder: drive, syncBooks: true });

    assert.equal(await retireDriveMode(), true);
    assert.equal(await fs.readFile(path.join(data, 'books', 'livre', 'texte.md'), 'utf-8'), 'version Drive');
    assert.ok(existsSync(path.join(data, 'books', 'autre', 'book.json')));
    const conflits = await fs.readdir(path.join(data, 'conflits'));
    assert.equal(conflits.length, 1);
    assert.equal(
      await fs.readFile(path.join(data, 'conflits', conflits[0], 'livre', 'texte.md'), 'utf-8'),
      'ancienne version du PC',
    );
    // Le dossier Drive n'est pas touché.
    assert.equal(await fs.readFile(path.join(drive, 'books', 'livre', 'texte.md'), 'utf-8'), 'version Drive');
    const s = await readSettingsFile();
    assert.equal(s.syncMode, 'cloud');
    assert.equal(s.driveFolder, null);
    assert.match(syncView().notice, /autre, livre|livre, autre/);
    // Deuxième lancement : plus rien à faire.
    assert.equal(await retireDriveMode(), true);
    assert.equal((await fs.readdir(path.join(data, 'conflits'))).length, 1);
  });

  it('dossier Drive introuvable : rien ne change et la synchronisation attend', async () => {
    await writeSettings({ syncMode: 'drive', driveFolder: path.join(tmp, 'absent'), syncBooks: true });
    assert.equal(await retireDriveMode(), false);
    assert.equal((await readSettingsFile()).syncMode, 'drive');
    assert.equal(syncView().notice, null);
  });

  it('« Aucune » devient le service (rien ne part tant que le PC n’est pas connecté)', async () => {
    await writeSettings({ syncMode: 'off', syncBooks: false });
    assert.equal(await retireDriveMode(), true);
    const s = await readSettingsFile();
    assert.equal(s.syncMode, 'cloud');
    assert.equal(s.syncBooks, true);
  });
});
