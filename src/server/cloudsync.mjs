// Synchronisation des livres avec le service de Lantern (Cloudflare), fichier par fichier.
//
// Le dossier des données garde, dans .lantern/synchro.json, l'empreinte (SHA-256) de chaque fichier tel qu'il était à
// la dernière synchronisation : c'est la « base ». Pour chaque fichier de books/…, on compare trois empreintes :
// celle du PC (local), celle du service (distant) et la base.
//   - local = distant : rien à faire ;
//   - local = base : seul le service a changé → le fichier est reçu (ou supprimé sur le PC) ;
//   - distant = base : seul le PC a changé → le fichier est envoyé (ou supprimé sur le service) ;
//   - les deux ont changé différemment (modifié sur deux PC hors ligne) : la version de ce PC reste en place et est
//     envoyée ; celle de l'autre PC est gardée dans conflits/<date>/… . Une modification l'emporte toujours sur une
//     suppression.
// Le service refuse un envoi dont la base n'est plus la sienne (409) : le fichier est repris au tour suivant.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import i18n from './i18n.cjs';

const { t } = i18n;

export const STATE_DIR = '.lantern';
const STATE_FILE = 'synchro.json';
const TMP_SUFFIX = '.lantern-tmp';
const IGNORED = new Set(['thumbs.db', 'desktop.ini', '.ds_store']);

/** Même règle que le service : books/<livre>/…, sans chemin relatif ni caractère interdit sous Windows. */
export function validPath(chemin) {
  if (typeof chemin !== 'string' || chemin.length > 400) return false;
  if (!/^books\/[^/]+\/./.test(chemin)) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\\\0-\x1f<>:"|?*]/.test(chemin)) return false;
  return chemin.split('/').every((p) => p !== '' && p !== '.' && p !== '..' && !p.endsWith(' ') && !p.endsWith('.'));
}

const ignoredName = (name) =>
  name.startsWith('.') || name.startsWith('~') || name.endsWith(TMP_SUFFIX) || IGNORED.has(name.toLowerCase());

export function hashFile(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('error', reject)
      .on('end', () => resolve(h.digest('hex')));
  });
}
const hashBuffer = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ----- État local -----

const statePath = (root) => path.join(root, STATE_DIR, STATE_FILE);

export async function readState(root) {
  try {
    const s = JSON.parse(await fs.readFile(statePath(root), 'utf-8'));
    if (s && typeof s === 'object' && s.fichiers && typeof s.fichiers === 'object') return s;
  } catch {
    // Absent ou illisible : première synchronisation.
  }
  return { compte: null, version: 0, fichiers: {} };
}

async function writeState(root, state) {
  await fs.mkdir(path.join(root, STATE_DIR), { recursive: true });
  const file = statePath(root);
  await fs.writeFile(`${file}${TMP_SUFFIX}`, JSON.stringify(state) + '\n', 'utf-8');
  await fs.rename(`${file}${TMP_SUFFIX}`, file);
}

// ----- Fichiers du PC -----

/** Fichiers de books/… : Map chemin → { size, mtime, file } ; skipped : noms que le service refuserait. */
async function scan(root) {
  const files = new Map();
  const skipped = [];
  const walk = async (dir, rel) => {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    for (const e of entries) {
      if (ignoredName(e.name)) continue;
      const r = `${rel}/${e.name}`;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, r);
      else if (e.isFile()) {
        if (!validPath(r)) {
          skipped.push(r);
          continue;
        }
        const st = await fs.stat(full).catch(() => null);
        if (st) files.set(r, { size: st.size, mtime: Math.round(st.mtimeMs), file: full });
      }
    }
  };
  await walk(path.join(root, 'books'), 'books');
  return { files, skipped };
}

// Empreinte d'un fichier du PC, sans le relire s'il n'a pas changé (même taille, même date) depuis la synchronisation.
async function localHash(entry, known) {
  if (known && known.taille === entry.size && known.mtime === entry.mtime) return known.empreinte;
  return hashFile(entry.file);
}

const toFile = (root, chemin) => path.join(root, ...chemin.split('/'));

async function removeEmptyParents(root, file) {
  const stop = path.join(root, 'books');
  let dir = path.dirname(file);
  while (dir.startsWith(stop) && dir !== stop) {
    try {
      await fs.rmdir(dir);
    } catch {
      return;
    }
    dir = path.dirname(dir);
  }
}

async function writeAtomic(file, buf) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}${TMP_SUFFIX}`, buf);
  await fs.rename(`${file}${TMP_SUFFIX}`, file);
  const st = await fs.stat(file);
  return { taille: st.size, mtime: Math.round(st.mtimeMs) };
}

const stamp = (d) => d.toISOString().slice(0, 16).replace('T', ' ').replace(':', 'h');

// ----- Changements du service -----

/** Changements depuis `since` : Map chemin → { empreinte | null, taille } et la version atteinte. */
async function remoteChanges(client, since) {
  const changes = new Map();
  let version = since;
  let from = since;
  for (;;) {
    const page = await client.changes(from);
    for (const f of page.fichiers) {
      changes.set(f.chemin, { empreinte: f.empreinte, taille: f.taille });
      from = Math.max(from, f.version);
    }
    version = Math.max(version, page.version);
    if (!page.suite) break;
  }
  return { changes, version };
}

/**
 * Un tour de synchronisation. Ne lève une erreur (ServiceError) que si le service est injoignable ou refuse la
 * connexion ; les problèmes d'un fichier sont comptés dans `errors`.
 * Renvoie { received, sent, removedHere, removedThere, conflicts: [chemins], skipped, errors, retry, pending }.
 * `onChange()` est appelé avant la première modification d'un fichier du PC (l'interface rechargera les livres).
 */
export async function syncOnce({
  root,
  client,
  accountId,
  now = () => new Date(),
  onChange = () => {},
  log = () => {},
}) {
  let state = await readState(root);
  if (state.compte !== accountId) state = { compte: accountId, version: 0, fichiers: {} };
  const result = {
    received: 0,
    sent: 0,
    removedHere: 0,
    removedThere: 0,
    conflicts: [],
    skipped: [],
    errors: [],
    retry: false,
    pending: 0,
  };

  const { changes, version } = await remoteChanges(client, state.version);
  const { files, skipped } = await scan(root);
  result.skipped = skipped;

  let changedHere = false;
  const touchHere = () => {
    if (!changedHere) onChange();
    changedHere = true;
  };
  let conflictDir = null;
  const keepConflict = async (chemin, hash) => {
    conflictDir ||= path.join(root, 'conflits', stamp(now()));
    const buf = await client.download(hash);
    await writeAtomic(path.join(conflictDir, ...chemin.split('/')), buf);
    result.conflicts.push(chemin);
  };

  const paths = new Set([...files.keys(), ...changes.keys(), ...Object.keys(state.fichiers)]);
  let done = 0;
  for (const chemin of [...paths].sort()) {
    if (!validPath(chemin)) continue;
    const known = state.fichiers[chemin] || null;
    const base = known?.empreinte ?? null;
    const entry = files.get(chemin) || null;
    try {
      const local = entry ? await localHash(entry, known) : null;
      const remote = changes.has(chemin) ? changes.get(chemin).empreinte : base;
      const file = toFile(root, chemin);

      if (local === remote) {
        if (local) state.fichiers[chemin] = { empreinte: local, taille: entry.size, mtime: entry.mtime };
        else delete state.fichiers[chemin];
      } else if (local === base) {
        // Seul le service a changé.
        touchHere();
        if (remote) {
          const buf = await client.download(remote);
          if (hashBuffer(buf) !== remote) throw new Error(t('sync.corrupted'));
          state.fichiers[chemin] = { empreinte: remote, ...(await writeAtomic(file, buf)) };
          result.received++;
        } else {
          await fs.rm(file, { force: true });
          await removeEmptyParents(root, file);
          delete state.fichiers[chemin];
          result.removedHere++;
        }
      } else if (remote === base) {
        // Seul le PC a changé.
        if (local) await upload(chemin, remote);
        else {
          await client.remove(chemin, remote);
          delete state.fichiers[chemin];
          result.removedThere++;
        }
      } else if (!local) {
        // Supprimé ici, modifié ailleurs : la modification l'emporte.
        touchHere();
        const buf = await client.download(remote);
        state.fichiers[chemin] = { empreinte: remote, ...(await writeAtomic(file, buf)) };
        result.received++;
      } else {
        // Modifié des deux côtés : la version de ce PC reste, celle du service est mise de côté.
        if (remote) await keepConflict(chemin, remote);
        await upload(chemin, remote);
      }
    } catch (err) {
      if (err.reason === 'conflict') result.retry = true;
      else if (['offline', 'signin', 'blocked'].includes(err.reason)) {
        await writeState(root, state);
        throw err;
      } else result.errors.push({ chemin, message: err.message, reason: err.reason || 'error' });
    }
    if (++done % 25 === 0) await writeState(root, state);
  }

  // Envoie la version du PC telle qu'elle est maintenant (relue : elle a pu changer depuis le début du tour).
  async function upload(chemin, remote) {
    const file = toFile(root, chemin);
    const st = await fs.stat(file);
    const buf = await fs.readFile(file);
    const hash = hashBuffer(buf);
    await client.put(chemin, remote, hash, buf);
    state.fichiers[chemin] = { empreinte: hash, taille: st.size, mtime: Math.round(st.mtimeMs) };
    result.sent++;
  }

  // La version atteinte n'est retenue que si tout est passé : sinon, le tour suivant revoit ces changements.
  if (!result.retry && !result.errors.length) state.version = version;
  result.pending = result.errors.length + (result.retry ? 1 : 0);
  await writeState(root, state);
  log(
    t('log.syncSummary', {
      received: result.received,
      sent: result.sent,
      removed: result.removedHere + result.removedThere,
      conflicts: result.conflicts.length,
    }),
  );
  return result;
}
