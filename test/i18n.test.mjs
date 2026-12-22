// Langue de l'interface : dictionnaires complets, choix au premier lancement, titres de chapitre en anglais.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

import { createBook, getBook, headingTitle, addChapter, splitChapters } from '../src/server/library.mjs';
import { setDataRoot } from '../src/server/paths.mjs';
import { initInterface, languageView, saveLanguage } from '../src/server/settings.mjs';

const require = createRequire(import.meta.url);
const i18n = require('../src/server/i18n.cjs');
const en = require('../src/locales/en.json');
const fr = require('../src/locales/fr.json');

const ROOT = path.resolve(import.meta.dirname, '..');
const variables = (text) => new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));

describe('dictionnaires', () => {
  it('en.json et fr.json ont les mêmes clés', () => {
    assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  });

  it('fr.json n’utilise que des {variables} connues de en.json, et toutes sauf au singulier', () => {
    for (const key of Object.keys(en)) {
      const enVars = variables(en[key]);
      const frVars = variables(fr[key]);
      for (const name of frVars) assert.ok(enVars.has(name), `${key} : {${name}} inconnue en anglais`);
      if (!key.endsWith('.one')) assert.deepEqual([...frVars].sort(), [...enVars].sort(), key);
    }
  });

  it('chaque clé utilisée dans le code existe', () => {
    const missing = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.(m?js|cjs|tsx?)$/.test(entry.name))
          for (const m of fs.readFileSync(file, 'utf-8').matchAll(/\bt\(\s*['"`]([\w.-]+)['"`]/g))
            if (!(m[1] in en) && !(`${m[1]}.other` in en)) missing.push(`${path.relative(ROOT, file)} : ${m[1]}`);
      }
    };
    walk(path.join(ROOT, 'src'));
    assert.deepEqual(missing, []);
  });

  it('remplace les variables et choisit le pluriel selon la langue', () => {
    assert.equal(i18n.t('scene.delete.confirmShots', { id: 'S1', count: 1 }, 'en'), 'Delete S1 and its 1 shot?');
    assert.equal(i18n.t('scene.delete.confirmShots', { id: 'S1', count: 3 }, 'fr'), 'Supprimer S1 et ses 3 plans ?');
    assert.equal(i18n.t('clé.inconnue', undefined, 'fr'), 'clé.inconnue');
  });
});

describe('langue au lancement', () => {
  const saved = process.env.LANTERN_SETTINGS_DIR;
  let tmp;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-langue-'));
    process.env.LANTERN_SETTINGS_DIR = tmp;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.LANTERN_SETTINGS_DIR;
    else process.env.LANTERN_SETTINGS_DIR = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const settings = () => JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf-8'));

  it('garde le français, sans rien demander, pour un Lantern installé avant la 0.15', async () => {
    fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ autoUpdate: true }));
    await initInterface();
    assert.equal(settings().language, 'fr');
    assert.equal(settings().autoUpdate, true);
    assert.deepEqual(await languageView(), { language: 'fr', chosen: true });
  });

  it('reconnaît aussi une ancienne installation à son fichier affichage.json', async () => {
    fs.writeFileSync(path.join(tmp, 'affichage.json'), '{}');
    await initInterface();
    assert.equal(settings().language, 'fr');
  });

  it('demande la langue à une nouvelle installation, même si elle a été quittée avant le choix', async () => {
    await initInterface();
    assert.equal(settings().language, null);
    assert.equal((await languageView()).chosen, false);
    fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ ...settings(), seenVersion: '0.15.0' }));
    await initInterface();
    assert.equal(settings().language, null);
    assert.deepEqual(await saveLanguage('en'), { language: 'en', chosen: true });
    assert.equal(i18n.language(), 'en');
    await assert.rejects(saveLanguage('de'), { status: 400 });
  });
});

describe('livres en anglais', () => {
  let tmp;
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-livres-en-'));
    setDataRoot(tmp);
  });
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('reconnaît les titres « Chapter N »', () => {
    assert.equal(headingTitle('Chapter 3: The Crossing'), 'Chapter 3: The Crossing');
    const chapters = splitChapters(['Prologue', 'a', 'Chapter 1', 'b', 'Chapter 2', 'c']);
    assert.deepEqual(
      chapters.map((c) => c.title),
      ['Prologue', 'Chapter 1', 'Chapter 2'],
    );
  });

  it('écrit « Chapter N » dans un livre en anglais et « Chapitre N » dans un livre en français', async () => {
    const english = await createBook({ title: 'The Lighthouse', language: 'en' });
    assert.equal((await getBook(english.slug)).language, 'en');
    await addChapter(english.slug);
    assert.deepEqual(
      (await getBook(english.slug)).chapters.map((c) => c.title),
      ['Chapter 1', 'Chapter 2'],
    );
    const french = await createBook({ title: 'Le Phare', language: 'fr' });
    await addChapter(french.slug);
    assert.deepEqual(
      (await getBook(french.slug)).chapters.map((c) => c.title),
      ['Chapitre 1', 'Chapitre 2'],
    );
  });
});

describe('messages du service de synchronisation', () => {
  const reply = (status, data) => async () => new Response(JSON.stringify(data), { status });
  const failure = async (fetchImpl) => {
    const { createClient } = await import('../src/server/cloudapi.mjs');
    return createClient({ jeton: 'x', base: 'http://service', fetchImpl })
      .account()
      .then(
        () => assert.fail('erreur attendue'),
        (err) => err,
      );
  };
  afterEach(() => i18n.setLanguage('en'));

  it('traduit les erreurs qui ont un code, dans la langue de l’interface', async () => {
    i18n.setLanguage('fr');
    const quota = await failure(reply(413, { erreur: "This account's sync space is full.", code: 'quota' }));
    assert.equal(quota.reason, 'quota');
    assert.equal(quota.message, fr['cloud.error.quota']);
    const last = await failure(reply(409, { erreur: 'This is the only way…', code: 'derniere-identite' }));
    assert.equal(last.message, fr['cloud.error.lastIdentity']);
    const blocked = await failure(reply(403, { erreur: '…', code: 'bloque', motif: 'abus' }));
    assert.equal(blocked.message, 'Ce compte ne peut plus utiliser la synchronisation : abus');
  });

  it('donne le message du service, après le numéro, pour une erreur sans code', async () => {
    i18n.setLanguage('en');
    const err = await failure(reply(400, { erreur: 'File path refused.' }));
    assert.equal(err.message, 'Sync service error (400): File path refused.');
  });
});
