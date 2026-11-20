// Synchronisation des livres entre les PC, sans attendre une release.
//
// Le code de Lantern installé reste celui de la dernière release (dossier de l'installation, ROOT).
// Les livres, eux, vivent dans une copie de travail Git à part (DATA_DIR, « .lantern-livres » dans le dossier
// de Lantern) qui suit la branche principale de GitHub : ce que « Commit et push » envoie depuis un PC arrive
// sur les autres au lancement, puis toutes les cinq minutes. Seuls les fichiers books/… y sont utilisés.
//
// Mise en place (une fois par PC) : la copie est créée depuis GitHub, puis les modifications des livres faites
// sur ce PC et pas encore envoyées y sont reportées (fusionnées si GitHub a aussi changé le fichier ; en cas de
// désaccord, la version de ce PC est mise de côté dans .lantern-conflits/). Le dossier books/ de l'installation
// est ensuite remis à l'état de la release ; ses modifications restent dans un « git stash » de l'installation.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT, DATA_DIR, DATA_BRANCH, dataRoot, setDataRoot, synced, bumpGeneration, dataGeneration } from './paths.mjs';
import { git, tryGit, exclusive, mainBranch, fetchArgs, integrateRemote, describeBlocked, parseStatus, isData, QUIET } from './git.mjs';
import { readSettings } from './settings.mjs';
import { explainNetworkError } from './update.mjs';

const MINUTE = 60_000;
export const SYNC_INTERVAL = 5 * MINUTE;

const state = { status: 'idle', message: '', at: null, received: 0, conflicts: [] };

export function syncView() {
  return { ...state, synced: synced(), generation: dataGeneration() };
}

const record = (status, message, extra = {}) => Object.assign(state, { status, message, at: new Date().toISOString(), ...extra });

// Contenu brut d'un fichier dans Git (« <commit>:<chemin> »), ou null.
function blob(spec, cwd = ROOT) {
  return new Promise((resolve) => {
    execFile('git', ['cat-file', 'blob', spec], { cwd, encoding: 'buffer', windowsHide: true, maxBuffer: 200 * 1024 * 1024, timeout: MINUTE }, (err, out) =>
      resolve(err ? null : out),
    ).stdin?.end();
  });
}

const readOrNull = (file) => fs.readFile(file).catch(() => null);
const same = (a, b) => (a == null && b == null) || (a != null && b != null && Buffer.compare(a, b) === 0);
const isText = (buf) => buf != null && !buf.subarray(0, 8000).includes(0);
const toLF = (buf) => (isText(buf) && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);

// Fusion à trois versions d'un fichier texte (git merge-file) : le résultat, ou null en cas de désaccord.
async function mergeText(base, ours, theirs) {
  if (![base, ours, theirs].every(isText)) return null;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-fusion-'));
  try {
    const [o, b, t] = ['ici', 'base', 'github'].map((n) => path.join(dir, n));
    await Promise.all([fs.writeFile(o, ours), fs.writeFile(b, base), fs.writeFile(t, theirs)]);
    return await new Promise((resolve) => {
      execFile('git', ['merge-file', '-p', o, b, t], { encoding: 'buffer', windowsHide: true, maxBuffer: 200 * 1024 * 1024 }, (err, out) =>
        resolve(err ? null : out),
      ).stdin?.end();
    });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function writeOrRemove(file, content) {
  if (content == null) {
    await fs.rm(file, { force: true });
    return;
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

/**
 * Reporte dans la copie synchronisée les changements des livres faits dans l'installation et absents de GitHub :
 * commits pas encore envoyés et modifications pas encore enregistrées.
 * base = dernier état commun avec GitHub ; ici = fichier de l'installation ; github = fichier de la copie.
 */
async function carryOver(remote) {
  const base = (await tryGit(['merge-base', 'HEAD', remote], { cwd: ROOT })) || remote;
  const changed = new Set(
    (await tryGit(['diff', '--name-only', '--no-renames', base, '--', 'books/'], { cwd: ROOT })).split('\n').filter(Boolean),
  );
  for (const f of parseStatus(await git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--', 'books/'], { cwd: ROOT })))
    changed.add(f.path);
  const conflicts = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const rel of [...changed].filter(isData)) {
    const parts = rel.split('/');
    // Fins de ligne ramenées à LF : sous Windows, Git peut écrire les fichiers en CRLF alors qu'il les garde en LF.
    const [ours, theirs, before] = (
      await Promise.all([readOrNull(path.join(ROOT, ...parts)), readOrNull(path.join(DATA_DIR, ...parts)), blob(`${base}:${rel}`)])
    ).map(toLF);
    const target = path.join(DATA_DIR, ...parts);
    if (same(ours, theirs)) continue;
    // GitHub n'a pas touché ce fichier : la version de ce PC s'applique telle quelle.
    if (same(theirs, before)) {
      await writeOrRemove(target, ours);
      continue;
    }
    if (ours != null && theirs != null && before != null) {
      const merged = await mergeText(before, ours, theirs);
      if (merged) {
        await fs.writeFile(target, merged);
        continue;
      }
    }
    // Désaccord : la version de GitHub est gardée, celle de ce PC est mise de côté.
    if (ours != null) {
      const aside = path.join(ROOT, '.lantern-conflits', stamp, ...parts);
      await writeOrRemove(aside, ours);
      conflicts.push(rel);
    }
  }
  return { base, conflicts };
}

// Crée la copie synchronisée des livres (voir en tête du fichier). Appelée dans exclusive().
async function setUp(branch) {
  const remote = `refs/remotes/origin/${branch}`;
  await git(['worktree', 'prune'], { cwd: ROOT }).catch(() => {});
  // Reste d'une tentative interrompue : il est mis de côté, jamais effacé.
  if (existsSync(DATA_DIR)) await fs.rename(DATA_DIR, `${DATA_DIR}-${Date.now()}`);
  await git(['worktree', 'add', '--quiet', '-B', DATA_BRANCH, DATA_DIR, remote], { cwd: ROOT, timeout: 5 * MINUTE });

  const { base, conflicts } = await carryOver(remote);

  // Le dossier books/ de l'installation ne sert plus : il revient à l'état de la release, pour que les mises à jour
  // de Lantern passent toujours. Ses modifications restent récupérables (git stash, référence refs/lantern/avant-synchro).
  await git(['update-ref', 'refs/lantern/avant-synchro', 'HEAD'], { cwd: ROOT });
  const dirty = await tryGit(['status', '--porcelain', '--untracked-files=all', '--', 'books/'], { cwd: ROOT });
  if (dirty) await git(['stash', 'push', '--include-untracked', '--quiet', '-m', 'Lantern : livres reportés dans .lantern-livres', '--', 'books/'], { cwd: ROOT });
  // Commits de livres pas encore envoyés : leur contenu est maintenant dans la copie synchronisée.
  const local = (await tryGit(['diff', '--name-only', '--no-renames', base, 'HEAD'], { cwd: ROOT })).split('\n').filter(Boolean);
  const clean = !(await tryGit(['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT }));
  if (local.length && local.every(isData) && clean) await git(['reset', '--quiet', '--hard', base], { cwd: ROOT });

  setDataRoot(DATA_DIR);
  bumpGeneration();
  return conflicts;
}

// La copie synchronisée existe-t-elle et répond-elle ? Sinon Lantern revient aux livres de l'installation.
async function checkDataDir() {
  if (!synced()) return;
  const ok = (await tryGit(['rev-parse', '--is-inside-work-tree'], { cwd: DATA_DIR })) === 'true';
  if (!ok) {
    setDataRoot(ROOT);
    bumpGeneration();
  }
}

let running = null;
let lastRun = 0;

/**
 * Récupère les livres envoyés depuis les autres PC (et met la synchronisation en place la première fois).
 * Ne lève pas d'erreur : l'état est décrit dans syncView(). `manual` : demandé depuis Paramètres.
 */
export function syncBooks({ manual = false } = {}) {
  if (running) return running;
  running = (async () => {
    const settings = await readSettings().catch(() => ({ syncBooks: true }));
    if (!settings.syncBooks) {
      record('off', 'Synchronisation désactivée : les livres des autres PC arrivent seulement lors de « Commit et push ».');
      return syncView();
    }
    await exclusive(async () => {
      try {
        await git(['--version']);
      } catch {
        return record('error', "Git n'est pas installé : synchronisation impossible.");
      }
      if ((await tryGit(['rev-parse', '--is-inside-work-tree'], { cwd: ROOT })) !== 'true')
        return record('error', "Ce dossier n'est pas une installation Git de Lantern : synchronisation impossible.");
      if (!(await tryGit(['remote', 'get-url', 'origin'], { cwd: ROOT }))) return record('error', "Le dépôt n'a pas de dépôt distant « origin ».");
      const branch = await mainBranch();
      try {
        await git(fetchArgs(branch), { cwd: ROOT, timeout: MINUTE, env: manual ? {} : QUIET });
      } catch (err) {
        const { reason, message } = explainNetworkError(err);
        return record(reason, message);
      }
      await checkDataDir();
      let conflicts = state.conflicts;
      if (!synced()) {
        try {
          conflicts = await setUp(branch);
        } catch (err) {
          const last = (err.stderr || err.message || '').trim().split('\n').filter(Boolean).pop();
          return record('error', `La synchronisation des livres n'a pas pu être mise en place : ${last || 'erreur Git'}.`);
        }
      }
      const result = await integrateRemote(`refs/remotes/origin/${branch}`);
      if (result.status === 'blocked') return record('blocked', describeBlocked(result.files), { conflicts });
      if (result.status === 'conflict')
        return record('conflict', `Les changements venus de GitHub n'ont pas pu être intégrés (${result.message}). Envoyer d'abord ceux de ce PC avec « Commit et push ».`, { conflicts });
      const n = result.received.length;
      record(
        'ok',
        n ? `${n} fichier${n > 1 ? 's' : ''} reçu${n > 1 ? 's' : ''} d'un autre PC.` : 'Les livres sont à jour.',
        { received: n, conflicts },
      );
    });
    lastRun = Date.now();
    return syncView();
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Attend la fin d'une synchronisation en cours (les écritures des livres attendent qu'elle soit finie). */
export const syncIdle = () => running || Promise.resolve();

// Au lancement, puis toutes les cinq minutes (si la synchronisation est activée).
export function startSyncLoop() {
  const tick = () => {
    if (Date.now() - lastRun >= SYNC_INTERVAL - 5000) syncBooks().catch(() => {});
  };
  setTimeout(tick, 1500);
  const timer = setInterval(tick, SYNC_INTERVAL);
  timer.unref?.();
  return timer;
}

export { dataRoot };
