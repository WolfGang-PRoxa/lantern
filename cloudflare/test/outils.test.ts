import test from 'node:test';
import assert from 'node:assert/strict';
import { cheminValide, lireEtat, nomAppareil, signerEtat } from '../src/outils.ts';

test('chemins des livres acceptés', () => {
  for (const c of ['books/livre/texte.md', 'books/a/images/P01/1-x.png', 'books/livre/bible/personnages/Éa.md'])
    assert.equal(cheminValide(c), true, c);
});

test('chemins refusés', () => {
  for (const c of [
    '',
    'books/',
    'books/a',
    'books/../x/y',
    'books/a/../../x',
    '/books/a/b',
    'books\\a\\b',
    'autre/a/b',
    'books/a//b',
    'books/a/b.',
    'books/a/con:x',
    'books/a/' + 'x'.repeat(400),
    42,
  ])
    assert.equal(cheminValide(c), false, String(c));
});

test('état de connexion signé : relu tel quel, refusé si modifié ou expiré', async () => {
  const etat = { port: 4317, nonce: 'abcdefghijklmnopqrstuvwxyz', appareil: 'PC', expire: Date.now() + 60_000 };
  const signe = await signerEtat(etat, 'secret');
  assert.deepEqual(await lireEtat(signe, 'secret'), etat);
  assert.equal(await lireEtat(signe, 'autre-secret'), null);
  const [corps, sig] = signe.split('.');
  assert.equal(await lireEtat(`${corps}x.${sig}`, 'secret'), null);
  assert.equal(await lireEtat(signe, 'secret', Date.now() + 120_000), null);
  assert.equal(await lireEtat(await signerEtat({ ...etat, port: 80 }, 'secret'), 'secret'), null);
});

test("nom de l'appareil nettoyé", () => {
  assert.equal(nomAppareil('  PC-AORUS\n '), 'PC-AORUS');
  assert.equal(nomAppareil(''), 'PC');
  assert.equal(nomAppareil('x'.repeat(100)).length, 60);
});
