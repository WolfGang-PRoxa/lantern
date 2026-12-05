import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64url,
  cheminValide,
  identiteGoogle,
  identiteValide,
  lireEtat,
  nomAppareil,
  signerEtat,
} from '../src/outils.ts';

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
  const etat = {
    fournisseur: 'github' as const,
    port: 4317,
    nonce: 'abcdefghijklmnopqrstuvwxyz',
    appareil: 'PC',
    expire: Date.now() + 60_000,
  };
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

test('état signé par le service 1.0 (sans fournisseur) : lu comme GitHub', async () => {
  const ancien = { port: 4317, nonce: 'abcdefghijklmnopqrstuvwxyz', appareil: 'PC', expire: Date.now() + 60_000 };
  const signe = await signerEtat(ancien as never, 'secret');
  assert.equal((await lireEtat(signe, 'secret'))?.fournisseur, 'github');
  const autre = await signerEtat({ ...ancien, fournisseur: 'autre' } as never, 'secret');
  assert.equal(await lireEtat(autre, 'secret'), null);
});

test('identités acceptées et refusées', () => {
  for (const i of ['github:194086681', 'google:1234567890', 'google:essai-1']) assert.equal(identiteValide(i), true, i);
  for (const i of ['github:abc', 'google:', 'gitlab:1', 'google:a/b', 42])
    assert.equal(identiteValide(i), false, String(i));
});

test("jeton d'identité Google : émetteur, destinataire et expiration vérifiés", () => {
  const jeton = (infos: Record<string, unknown>) => `x.${base64url(new TextEncoder().encode(JSON.stringify(infos)))}.y`;
  const bon = {
    iss: 'https://accounts.google.com',
    aud: 'client',
    exp: Date.now() / 1000 + 60,
    sub: '1234',
    email: 'a@b.fr',
    email_verified: true,
  };
  assert.deepEqual(identiteGoogle(jeton(bon), 'client'), { id: '1234', nom: 'a@b.fr' });
  assert.equal(identiteGoogle(jeton({ ...bon, aud: 'autre' }), 'client'), null);
  assert.equal(identiteGoogle(jeton({ ...bon, iss: 'https://evil.example' }), 'client'), null);
  assert.equal(identiteGoogle(jeton({ ...bon, exp: 1 }), 'client'), null);
  assert.equal(identiteGoogle(jeton({ ...bon, email_verified: false }), 'client')?.nom, 'Google 1234');
  assert.equal(identiteGoogle('pas-un-jeton', 'client'), null);
});
