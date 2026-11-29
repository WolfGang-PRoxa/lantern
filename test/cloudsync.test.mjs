// Synchronisation des livres avec le service : deux PC (deux dossiers) et un faux service en mémoire qui applique les
// mêmes règles que le Worker (base vérifiée à chaque envoi, versions, suppressions).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { syncOnce, validPath } from '../src/server/cloudsync.mjs';
import { ServiceError } from '../src/server/cloudapi.mjs';

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function fakeService() {
  const files = new Map(); // chemin → { empreinte, taille, version }
  const blobs = new Map();
  let version = 0;
  const current = (c) => files.get(c)?.empreinte ?? null;
  const service = {
    files,
    offline: false,
    client() {
      const guard = () => {
        if (service.offline) throw new ServiceError('offline', 'hors ligne');
      };
      return {
        async changes(since) {
          guard();
          const list = [...files.entries()]
            .filter(([, f]) => f.version > since)
            .map(([chemin, f]) => ({ chemin, ...f }))
            .sort((a, b) => a.version - b.version);
          return { version, fichiers: list, suite: false };
        },
        async download(hash) {
          guard();
          if (!blobs.has(hash)) throw new ServiceError('error', 'introuvable');
          return Buffer.from(blobs.get(hash));
        },
        async put(chemin, base, hash, buf) {
          guard();
          assert.equal(sha(buf), hash);
          if ((current(chemin) ?? '') !== (base ?? '')) throw new ServiceError('conflict', 'conflit');
          blobs.set(hash, Buffer.from(buf));
          files.set(chemin, { empreinte: hash, taille: buf.length, version: ++version });
          return { version };
        },
        async remove(chemin, base) {
          guard();
          if ((current(chemin) ?? '') !== (base ?? '')) throw new ServiceError('conflict', 'conflit');
          files.set(chemin, { empreinte: null, taille: 0, version: ++version });
          return { version };
        },
      };
    },
    text(chemin) {
      const h = current(chemin);
      return h ? blobs.get(h).toString('utf-8') : null;
    },
  };
  return service;
}

async function pc(name) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `lantern-${name}-`));
  const at = (rel) => path.join(root, ...rel.split('/'));
  return {
    root,
    async write(rel, text) {
      await fs.mkdir(path.dirname(at(rel)), { recursive: true });
      await fs.writeFile(at(rel), text);
      // Date différente à chaque écriture, même rapide : la synchronisation repère le changement à coup sûr.
      const t = new Date(Date.now() + Math.floor(Math.random() * 1e6));
      await fs.utimes(at(rel), t, t);
    },
    read: (rel) => fs.readFile(at(rel), 'utf-8').catch(() => null),
    remove: (rel) => fs.rm(at(rel), { force: true }),
    exists: (rel) =>
      fs.stat(at(rel)).then(
        () => true,
        () => false,
      ),
  };
}

const run = (p, svc, extra = {}) => syncOnce({ root: p.root, client: svc.client(), accountId: 1, ...extra });

test('chemins acceptés par la synchronisation', () => {
  assert.equal(validPath('books/livre/texte.md'), true);
  assert.equal(validPath('books/livre/images/P01/a.png'), true);
  assert.equal(validPath('books/livre'), false);
  assert.equal(validPath('books/../x/y'), false);
  assert.equal(validPath('conflits/x/y'), false);
});

test('un livre écrit sur un PC arrive sur l’autre, modifications et suppressions comprises', async () => {
  const svc = fakeService();
  const a = await pc('a');
  const b = await pc('b');
  await a.write('books/l/book.json', '{"title":"L"}');
  await a.write('books/l/texte.md', '# Un\n\nBonjour');
  await a.write('books/l/.cache', 'ignoré');

  const r1 = await run(a, svc);
  assert.equal(r1.sent, 2);
  assert.equal(svc.text('books/l/.cache'), null);

  let changed = 0;
  const r2 = await run(b, svc, { onChange: () => changed++ });
  assert.equal(r2.received, 2);
  assert.equal(changed, 1);
  assert.equal(await b.read('books/l/texte.md'), '# Un\n\nBonjour');

  // Rien n'a changé : rien ne circule.
  const r3 = await run(b, svc);
  assert.deepEqual([r3.sent, r3.received], [0, 0]);

  await b.write('books/l/texte.md', '# Un\n\nBonjour, monde');
  await b.write('books/l/images/P01/x.png', 'PNG');
  assert.equal((await run(b, svc)).sent, 2);
  assert.equal((await run(a, svc)).received, 2);
  assert.equal(await a.read('books/l/texte.md'), '# Un\n\nBonjour, monde');

  await a.remove('books/l/images/P01/x.png');
  assert.equal((await run(a, svc)).removedThere, 1);
  const r4 = await run(b, svc);
  assert.equal(r4.removedHere, 1);
  assert.equal(await b.exists('books/l/images/P01/x.png'), false);
  assert.equal(await b.exists('books/l/images'), false, 'dossiers vides retirés');
});

test('modifié sur deux PC : la version du PC reste, l’autre est gardée dans conflits/', async () => {
  const svc = fakeService();
  const a = await pc('a');
  const b = await pc('b');
  await a.write('books/l/texte.md', 'v1');
  await run(a, svc);
  await run(b, svc);

  await a.write('books/l/texte.md', 'version A');
  await b.write('books/l/texte.md', 'version B');
  await run(a, svc);
  const r = await run(b, svc, { now: () => new Date('2026-11-29T10:30:00Z') });
  assert.deepEqual(r.conflicts, ['books/l/texte.md']);
  assert.equal(await b.read('books/l/texte.md'), 'version B');
  assert.equal(await b.read('conflits/2026-11-29 10h30/books/l/texte.md'), 'version A');
  assert.equal(svc.text('books/l/texte.md'), 'version B');
  // Le PC A reçoit ensuite la version gardée.
  await run(a, svc);
  assert.equal(await a.read('books/l/texte.md'), 'version B');
});

test('supprimé ici mais modifié ailleurs : la modification l’emporte', async () => {
  const svc = fakeService();
  const a = await pc('a');
  const b = await pc('b');
  await a.write('books/l/note.md', 'v1');
  await run(a, svc);
  await run(b, svc);
  await a.write('books/l/note.md', 'v2');
  await b.remove('books/l/note.md');
  await run(a, svc);
  await run(b, svc);
  assert.equal(await b.read('books/l/note.md'), 'v2');
  assert.equal(svc.text('books/l/note.md'), 'v2');
});

test('mêmes fichiers déjà présents sur deux PC (copies Git d’avant) : rien n’est dupliqué', async () => {
  const svc = fakeService();
  const a = await pc('a');
  const b = await pc('b');
  for (const p of [a, b]) {
    await p.write('books/l/book.json', '{}');
    await p.write('books/l/texte.md', 'même texte');
  }
  await b.write('books/l/seulement-b.md', 'B');
  await run(a, svc);
  const r = await run(b, svc);
  assert.deepEqual([r.sent, r.received, r.conflicts.length], [1, 0, 0]);
  assert.equal((await run(a, svc)).received, 1);
});

test('hors ligne : erreur levée, rien de perdu, reprise au tour suivant', async () => {
  const svc = fakeService();
  const a = await pc('a');
  await a.write('books/l/texte.md', 'v1');
  svc.offline = true;
  await assert.rejects(run(a, svc), (e) => e.reason === 'offline');
  svc.offline = false;
  assert.equal((await run(a, svc)).sent, 1);
});

test('envoi refusé (409, un autre PC est passé entre-temps) : repris au tour suivant', async () => {
  const svc = fakeService();
  const a = await pc('a');
  const b = await pc('b');
  await a.write('books/l/texte.md', 'v1');
  await run(a, svc);
  await run(b, svc);
  await a.write('books/l/texte.md', 'A');
  // Le service change juste après la lecture des changements par A.
  const client = svc.client();
  const changes = client.changes;
  client.changes = async (since) => {
    const page = await changes(since);
    await b.write('books/l/texte.md', 'B');
    await run(b, svc);
    return page;
  };
  const r = await syncOnce({ root: a.root, client, accountId: 1 });
  assert.equal(r.retry, true);
  const r2 = await run(a, svc);
  assert.deepEqual(r2.conflicts, ['books/l/texte.md']);
  assert.equal(svc.text('books/l/texte.md'), 'A');
});
