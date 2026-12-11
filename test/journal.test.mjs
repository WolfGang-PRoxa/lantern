// Journal d'erreurs (standard « Erreurs et logs ») : format des lignes, rotation, masquage des secrets, journal.json.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { createApp, friendlyMessage } from '../src/server/index.mjs';

const require = createRequire(import.meta.url);
const journal = require('../src/server/journal.cjs');
// Les messages attendus ci-dessous sont ceux de l'interface en français.
require('../src/server/i18n.cjs').setLanguage('fr');

const saved = process.env.LANTERN_SETTINGS_DIR;
let tmp;

describe('journal d’erreurs', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-journal-'));
    process.env.LANTERN_SETTINGS_DIR = tmp;
    journal.setEcho(false);
    journal.resetForTests();
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.LANTERN_SETTINGS_DIR;
    else process.env.LANTERN_SETTINGS_DIR = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('écrit date, niveau, version et message dans logs/lantern.log', () => {
    journal.info('Lantern démarre.');
    journal.error('Échec :', new Error('boum'));
    const text = fs.readFileSync(path.join(tmp, 'logs', 'lantern.log'), 'utf-8');
    const lines = text.split('\n');
    const version = JSON.parse(fs.readFileSync('package.json', 'utf-8')).version;
    assert.match(
      lines[0],
      new RegExp(`^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d \\[INFO\\] ${version} Lantern démarre\\.$`),
    );
    assert.match(lines[1], /\[ERREUR\] .* Échec : Error: boum$/);
    // La pile suit, en retrait.
    assert.match(lines[2], /^ {4}\s*at /);
  });

  it('n’écrit qu’une fois la même entrée répétée', () => {
    journal.warn('Hors ligne.');
    journal.warn('Hors ligne.');
    const text = fs.readFileSync(journal.logFile(), 'utf-8');
    assert.equal(text.match(/Hors ligne/g).length, 1);
  });

  it('garde trois fichiers d’environ 1 Mo', () => {
    const big = 'mot '.repeat(3500);
    for (let i = 0; i < 260; i++) journal.info(`bloc ${i} ${big}`);
    const files = fs.readdirSync(path.join(tmp, 'logs')).sort();
    assert.deepEqual(files, ['lantern.1.log', 'lantern.2.log', 'lantern.log']);
    for (const f of files) assert.ok(fs.statSync(path.join(tmp, 'logs', f)).size <= journal.MAX_SIZE);
    // Le plus récent est dans lantern.log, les plus anciens ont disparu.
    assert.match(fs.readFileSync(journal.logFile(), 'utf-8'), /bloc 259 /);
    const all = files.map((f) => fs.readFileSync(path.join(tmp, 'logs', f), 'utf-8')).join('');
    assert.doesNotMatch(all, /bloc 0 /);
  });

  it('masque jetons, clés, codes, e-mails et nom du compte', () => {
    const cases = [
      ['Authorization: Bearer abcdefghijklmnop1234', 'abcdefghijklmnop1234'],
      ['{"jeton":"s3cr3t-valeur"}', 's3cr3t-valeur'],
      ['client_secret=GOCSPX-AbCdEf123456', 'GOCSPX-AbCdEf123456'],
      ['http://127.0.0.1:4317/api/compte/retour?code=4%2F0Abc&state=xyz.123', '4%2F0Abc'],
      ['jeton ghp_ABCDEFGHIJKLMNOPQRSTUVWX12', 'ghp_ABCDEFGHIJKLMNOPQRSTUVWX12'],
      ['clé KJH23kjh23KJH23kjh23KJH23kjh23KJH23kjh23xx', 'KJH23kjh23KJH23kjh23KJH23kjh23KJH23kjh23xx'],
      ['compte romain.exemple@gmail.com', 'romain.exemple@gmail.com'],
      ['at C:\\Users\\piaur\\AppData\\Local\\Programs\\Lantern\\main.cjs', 'piaur'],
      ['id_token eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl', 'eyJzdWIiOiIxMjMifQ'],
    ];
    for (const [text, secret] of cases) assert.ok(!journal.redact(text).includes(secret), journal.redact(text));
    // Les messages ordinaires restent lisibles.
    assert.equal(
      journal.redact('Synchronisation impossible : le service ne répond pas (ENOTFOUND).'),
      'Synchronisation impossible : le service ne répond pas (ENOTFOUND).',
    );
    assert.equal(journal.redact('The provided client secret is invalid'), 'The provided client secret is invalid');
    journal.error('Connexion :', { jeton: 'abc123secret', nom: 'x' });
    assert.doesNotMatch(fs.readFileSync(journal.logFile(), 'utf-8'), /abc123secret/);
  });

  it('journal.json garde les 100 dernières entrées', () => {
    for (let i = 0; i < 130; i++) journal.info(`entrée ${i}`);
    const { entries } = JSON.parse(fs.readFileSync(path.join(tmp, 'journal.json'), 'utf-8'));
    assert.equal(entries.length, journal.JSON_ENTRIES);
    assert.equal(entries.at(-1).message, 'entrée 129');
    assert.equal(entries[0].message, 'entrée 30');
    assert.equal(entries[0].niveau, 'info');
  });

  it('prépare un signalement avec la version, le système et les dernières lignes', () => {
    for (let i = 0; i < 250; i++) journal.info(`ligne ${i}`);
    const text = journal.report({ mode: 'desktop' });
    assert.match(text, /^Lantern \d+\.\d+\.\d+ \(application\)\nSystème : /);
    assert.match(text, /ligne 249/);
    assert.doesNotMatch(text, /ligne 49\n/);
    assert.equal(journal.tail(200).length, 200);
  });

  it('note les erreurs de la fenêtre, prépare le signalement et répond aux erreurs non prévues', async () => {
    const app = createApp({ mode: 'desktop', sync: false });
    app.get('/api/essai-panne', () => {
      throw Object.assign(new Error("EACCES: permission denied, open 'C:\\Users\\piaur\\x.json'"), { code: 'EACCES' });
    });
    // Le gestionnaire d'erreurs doit rester le dernier : la route d'essai passe devant.
    const stack = app._router.stack;
    stack.splice(stack.length - 2, 0, stack.pop());
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const post = (body) =>
        fetch(`${base}/api/log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }).then((r) => r.json());
      assert.deepEqual(await post({ message: 'TypeError: x is undefined', detail: 'at App (app.js:1:2) jeton=abc' }), {
        logged: true,
      });
      const log = fs.readFileSync(journal.logFile(), 'utf-8');
      assert.match(log, /\[ERREUR\] .* Fenêtre : TypeError: x is undefined at App/);
      assert.doesNotMatch(log, /jeton=abc/);

      const report = await fetch(`${base}/api/report`).then((r) => r.json());
      assert.match(report.text, /Fenêtre : TypeError/);
      assert.equal(report.issueUrl, 'https://github.com/WolfGang-PRoxa/lantern/issues/new');

      const res = await fetch(`${base}/api/essai-panne`);
      const body = await res.json();
      assert.equal(res.status, 500);
      assert.equal(body.error, friendlyMessage({ code: 'EACCES' }));
      assert.match(body.details, /^GET \/api\/essai-panne : EACCES /);
      assert.doesNotMatch(body.details, /piaur/);
      assert.match(fs.readFileSync(journal.logFile(), 'utf-8'), /\[ERREUR\] .* GET \/api\/essai-panne :/);
    } finally {
      server.close();
    }
  });
});
