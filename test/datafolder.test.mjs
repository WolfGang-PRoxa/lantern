// Migration 0.10 : la copie des livres quitte Documents\Lantern pour %LOCALAPPDATA%\Lantern\donnees.
// Reprise 0.11 : la copie Git devient un simple dossier des livres, synchronisé par le service de Lantern.
// Documents, %LOCALAPPDATA% (ou ~/.local/share) et les réglages sont simulés dans un dossier temporaire.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { defaultDataFolder, prepareDataLocation, retireGitCopy } from '../src/server/datafolder.mjs';

// Les messages attendus ci-dessous sont ceux de l'interface en français.
createRequire(import.meta.url)('../src/server/i18n.cjs').setLanguage('fr');

const ENV_KEYS = ['LANTERN_SETTINGS_DIR', 'LANTERN_DOCUMENTS_DIR', 'LANTERN_DATA_DIR', 'LOCALAPPDATA', 'XDG_DATA_HOME'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

const run = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: 'pipe', env: { ...process.env, LC_ALL: 'C' } }).trim();

let tmp;
let documents;
let settingsDir;

async function writeSettings(data) {
  await fs.mkdir(settingsDir, { recursive: true });
  await fs.writeFile(path.join(settingsDir, 'settings.json'), JSON.stringify(data));
}

const readSettingsFile = () =>
  fs.readFile(path.join(settingsDir, 'settings.json'), 'utf-8').then(JSON.parse, () => ({}));

/**
 * Copie des livres de Lantern comme la laissent les versions 0.8 et 0.9 : un commit envoyé sur GitHub (dépôt nu local),
 * un commit pas encore envoyé, une modification pas encore enregistrée et une version mise de côté dans conflits/.
 */
async function makeLanternCopy(dir) {
  const remote = path.join(tmp, 'github.git');
  run(tmp, 'init', '--quiet', '--bare', remote);
  await fs.mkdir(path.join(dir, 'books', 'livre'), { recursive: true });
  run(dir, 'init', '--quiet');
  run(dir, 'symbolic-ref', 'HEAD', 'refs/heads/lantern-livres');
  run(dir, 'config', 'user.name', 'Test');
  run(dir, 'config', 'user.email', 'test@example.com');
  run(dir, 'config', 'lantern.donnees', 'true');
  run(dir, 'remote', 'add', 'origin', remote);
  await fs.appendFile(path.join(dir, '.git', 'info', 'exclude'), '\n/conflits/\n');
  const texte = path.join(dir, 'books', 'livre', 'texte.md');
  await fs.writeFile(texte, '# Chapitre 1\n\nDébut.\n');
  run(dir, 'add', '-A');
  run(dir, 'commit', '--quiet', '-m', 'envoyé');
  run(dir, 'push', '--quiet', 'origin', 'lantern-livres:main');
  run(dir, 'fetch', '--quiet', 'origin');
  await fs.writeFile(path.join(dir, 'books', 'livre', 'plan.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
  run(dir, 'add', '-A');
  run(dir, 'commit', '--quiet', '-m', 'pas encore envoyé');
  await fs.appendFile(texte, '\nSuite pas encore enregistrée.\n');
  await fs.mkdir(path.join(dir, 'conflits', '2026-11-01'), { recursive: true });
  await fs.writeFile(path.join(dir, 'conflits', '2026-11-01', 'texte.md'), 'version de ce PC\n');
  return run(dir, 'rev-parse', 'HEAD');
}

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-donnees-'));
  documents = path.join(tmp, 'Documents');
  settingsDir = path.join(tmp, 'Roaming', 'Lantern');
  await fs.mkdir(documents, { recursive: true });
  process.env.LANTERN_SETTINGS_DIR = settingsDir;
  process.env.LANTERN_DOCUMENTS_DIR = documents;
  process.env.LOCALAPPDATA = path.join(tmp, 'Local');
  process.env.XDG_DATA_HOME = path.join(tmp, 'Local');
  delete process.env.LANTERN_DATA_DIR;
});

afterEach(async () => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('dossier des données par défaut', () => {
  it('est dans le dossier local de l’utilisateur, plus dans Documents', async () => {
    const dir = await defaultDataFolder();
    assert.equal(path.basename(dir), 'donnees');
    assert.ok(dir.startsWith(path.join(tmp, 'Local')), dir);
    assert.ok(!dir.startsWith(documents), dir);
  });
});

describe('migration depuis Documents\\Lantern (0.10)', () => {
  it('déplace la copie avec ses commits pas encore envoyés, ses modifications et ses conflits', async () => {
    const old = path.join(documents, 'Lantern');
    const sha = await makeLanternCopy(old);
    const target = await defaultDataFolder();

    const view = await prepareDataLocation();

    assert.equal(view.error, null);
    assert.equal(view.active, target);
    assert.match(view.notice, /déplacés/);
    assert.ok(!existsSync(old), 'Documents\\Lantern est supprimé une fois la copie en place');
    assert.equal(run(target, 'rev-parse', 'HEAD'), sha);
    assert.equal(run(target, 'rev-list', '--count', 'origin/main..HEAD'), '1');
    // .lantern/ : marque du dossier posée à la reprise (0.11), hors de l'ancienne copie Git.
    assert.equal(run(target, 'status', '--porcelain'), 'M books/livre/texte.md\n?? .lantern/');
    assert.match(await fs.readFile(path.join(target, 'books', 'livre', 'texte.md'), 'utf-8'), /pas encore enregistrée/);
    assert.equal(
      await fs.readFile(path.join(target, 'conflits', '2026-11-01', 'texte.md'), 'utf-8'),
      'version de ce PC\n',
    );
    assert.equal((await readSettingsFile()).dataFolder ?? null, null, 'le dossier par défaut reste implicite');
  });

  it('ne touche pas à un dossier choisi à la main dans Paramètres', async () => {
    const old = path.join(documents, 'Lantern');
    const sha = await makeLanternCopy(old);
    await writeSettings({ dataFolder: old });

    const view = await prepareDataLocation();

    assert.equal(view.error, null);
    assert.equal(view.active, old);
    assert.equal(run(old, 'rev-parse', 'HEAD'), sha);
    assert.ok(!existsSync(await defaultDataFolder()));
  });

  it('ne supprime rien si le nouveau dossier est déjà occupé', async () => {
    const old = path.join(documents, 'Lantern');
    const sha = await makeLanternCopy(old);
    const target = await defaultDataFolder();
    await fs.mkdir(target, { recursive: true });
    await fs.writeFile(path.join(target, 'autre.txt'), 'autre chose');

    const view = await prepareDataLocation();

    assert.match(view.error, /Rien n'a été supprimé/);
    assert.equal(view.active, old, 'la copie de Documents reste utilisée');
    assert.equal(run(old, 'rev-parse', 'HEAD'), sha);
    assert.equal(run(old, 'status', '--porcelain'), 'M books/livre/texte.md');
    assert.ok(existsSync(path.join(old, 'conflits', '2026-11-01', 'texte.md')));
    assert.equal(await fs.readFile(path.join(target, 'autre.txt'), 'utf-8'), 'autre chose');
  });

  it('garde les deux dossiers si une copie existe déjà au nouvel emplacement', async () => {
    const old = path.join(documents, 'Lantern');
    await makeLanternCopy(old);
    const target = await defaultDataFolder();
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.cp(old, target, { recursive: true });

    const view = await prepareDataLocation();

    assert.equal(view.error, null);
    assert.equal(view.active, target);
    assert.match(view.notice, /toujours là/);
    assert.ok(existsSync(path.join(old, '.git')), 'l’ancienne copie n’est pas supprimée sans vérification');
  });

  it('laisse en place un dossier Documents\\Lantern qui n’est pas une copie de Lantern', async () => {
    const old = path.join(documents, 'Lantern');
    await fs.mkdir(old, { recursive: true });
    await fs.writeFile(path.join(old, 'notes.txt'), 'à moi');
    // Une copie existe déjà au nouvel emplacement : la mise en place ne crée rien depuis le dépôt de l'installation.
    const target = await defaultDataFolder();
    await makeLanternCopy(target);

    const view = await prepareDataLocation();

    assert.equal(view.error, null);
    assert.equal(view.active, target);
    assert.equal(await fs.readFile(path.join(old, 'notes.txt'), 'utf-8'), 'à moi');
  });
});

describe('reprise d’une copie Git des livres (0.11)', () => {
  const readJson = (file) => fs.readFile(file, 'utf-8').then(JSON.parse);

  it('garde les fichiers, prend le dernier commit comme référence de relecture, puis retire .git', async () => {
    const dir = path.join(tmp, 'Livres');
    await makeLanternCopy(dir);
    await fs.writeFile(path.join(dir, 'books', 'livre', 'book.json'), JSON.stringify({ text: 'texte.md' }));
    run(dir, 'add', 'books/livre/book.json');
    run(dir, 'commit', '--quiet', '-m', 'fiche');
    process.env.LANTERN_DATA_DIR = dir;

    const view = await prepareDataLocation();

    assert.equal(view.error, null);
    assert.equal(view.active, dir);
    assert.match(await fs.readFile(path.join(dir, 'books', 'livre', 'texte.md'), 'utf-8'), /pas encore enregistrée/);
    assert.equal(
      await fs.readFile(path.join(dir, '.lantern', 'relecture', 'livre', 'texte.md'), 'utf-8'),
      '# Chapitre 1\n\nDébut.\n',
      'la référence de relecture est le texte du dernier commit',
    );
    assert.equal((await readJson(path.join(dir, '.lantern', 'donnees.json'))).git, 'a-retirer');

    await retireGitCopy(dir);
    assert.ok(!existsSync(path.join(dir, '.git')), "l'historique Git est retiré");
    assert.ok(existsSync(path.join(dir, 'conflits', '2026-11-01', 'texte.md')));
    assert.equal((await readJson(path.join(dir, '.lantern', 'donnees.json'))).git, 'retiree');

    // Lancement suivant : le dossier est reconnu à sa marque, sans Git.
    const again = await prepareDataLocation();
    assert.equal(again.error, null);
    assert.equal(again.active, dir);
  });

  it('crée un dossier vide marqué, sans Git, sur un nouveau PC', async () => {
    const view = await prepareDataLocation();
    const target = await defaultDataFolder();

    assert.equal(view.error, null);
    assert.equal(view.active, target);
    assert.ok(existsSync(path.join(target, 'books')));
    assert.ok(!existsSync(path.join(target, '.git')));
    assert.equal((await readJson(path.join(target, '.lantern', 'donnees.json'))).version, 1);
  });
});
