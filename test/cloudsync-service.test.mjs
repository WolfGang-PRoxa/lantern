// Essai de bout en bout avec le vrai Worker lancé en local (cd cloudflare && npm run dev, .dev.vars avec ESSAI=1) :
//   LANTERN_SYNC_TEST_URL=http://127.0.0.1:8787 node --test test/cloudsync-service.test.mjs
// Sans cette variable, l'essai est ignoré.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { syncOnce } from '../src/server/cloudsync.mjs';
import { createClient } from '../src/server/cloudapi.mjs';

const base = process.env.LANTERN_SYNC_TEST_URL;

test('deux PC synchronisés par le Worker local', { skip: !base && 'LANTERN_SYNC_TEST_URL absent' }, async () => {
  const id = Math.floor(Math.random() * 1e9) + 1000;
  const connect = async (appareil) => {
    const r = await (await fetch(`${base}/v1/essai/connexion?id=${id}&appareil=${appareil}`)).json();
    return createClient({ jeton: r.jeton, base });
  };
  const roots = await Promise.all(['a', 'b'].map((n) => fs.mkdtemp(path.join(os.tmpdir(), `lantern-svc-${n}-`))));
  const [ca, cb] = [await connect('A'), await connect('B')];
  const file = (root, rel) => path.join(root, ...rel.split('/'));
  await fs.mkdir(file(roots[0], 'books/l/images/P01'), { recursive: true });
  await fs.writeFile(file(roots[0], 'books/l/texte.md'), '# Un\n\nBonjour');
  await fs.writeFile(file(roots[0], 'books/l/images/P01/x.png'), Buffer.alloc(200_000, 7));

  assert.equal((await syncOnce({ root: roots[0], client: ca, accountId: id })).sent, 2);
  assert.equal((await syncOnce({ root: roots[1], client: cb, accountId: id })).received, 2);
  assert.equal(await fs.readFile(file(roots[1], 'books/l/texte.md'), 'utf-8'), '# Un\n\nBonjour');

  await fs.writeFile(file(roots[0], 'books/l/texte.md'), 'A');
  await fs.writeFile(file(roots[1], 'books/l/texte.md'), 'B');
  await syncOnce({ root: roots[0], client: ca, accountId: id });
  const r = await syncOnce({ root: roots[1], client: cb, accountId: id });
  assert.deepEqual(r.conflicts, ['books/l/texte.md']);
  await fs.rm(file(roots[1], 'books/l/images/P01/x.png'));
  await syncOnce({ root: roots[1], client: cb, accountId: id });
  await syncOnce({ root: roots[0], client: ca, accountId: id });
  assert.equal(await fs.readFile(file(roots[0], 'books/l/texte.md'), 'utf-8'), 'B');
  await assert.rejects(fs.stat(file(roots[0], 'books/l/images/P01/x.png')));
  const acc = await ca.account();
  assert.equal(acc.appareils.length, 2);
  assert.equal((await ca.trash()).fichiers.length, 1);
});
