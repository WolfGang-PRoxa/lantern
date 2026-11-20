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
import { ROOT, DATA_DIR, DATA_BRANCH, dataRoot, setDataRoot, synced, inDrive, gitDataDir, bumpGeneration, dataGeneration } from './paths.mjs';
import { git, tryGit, exclusive, mainBranch, fetchArgs, integrateRemote, describeBlocked, parseStatus, isData, QUIET } from './git.mjs';
import { readSettings } from './settings.mjs';
import { explainNetworkError } from './update.mjs';

const MINUTE = 60_000;
export const SYNC_INTERVAL = 5 * MINUTE;

const state = { status: 'idle', message: '', at: null, received: 0, conflicts: [] };

export function syncView() {
  return { ...state, synced: synced(), drive: inDrive() ? dataRoot() : null, generation: dataGeneration() };
}

// Mode choisi dans Paramètres : 'git' (GitHub, par défaut), 'drive' (dossier Google Drive) ou 'off'.
// (Les versions 0.6.x n'avaient que l'interrupteur syncBooks.)
export const syncModeOf = (settings) =>
  ['git', 'drive', 'off'].includes(settings.syncMode) ? settings.syncMode : settings.syncBooks === false ? 'off' : 'git';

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
    if (inDrive()) {
      record('drive', `Livres dans le dossier ${dataRoot()}, synchronisé par Google Drive.`);
      return syncView();
    }
    if (syncModeOf(settings) !== 'git') {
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
// En mode Google Drive : toutes les dix secondes, Lantern regarde si Drive a apporté des changements.
export function startSyncLoop() {
  const tick = () => {
    if (Date.now() - lastRun >= SYNC_INTERVAL - 5000) syncBooks().catch(() => {});
  };
  setTimeout(tick, 1500);
  const timer = setInterval(tick, SYNC_INTERVAL);
  timer.unref?.();
  const watch = setInterval(() => watchDrive().catch(() => {}), DRIVE_INTERVAL);
  watch.unref?.();
  return timer;
}

// ----- Synchronisation par un dossier Google Drive -----
// Les livres sont lus et écrits directement dans <dossier>/books/ ; Google Drive pour ordinateur, installé sur
// chaque PC, se charge de les faire passer de l'un à l'autre. Git ne sert plus pour les livres dans ce mode.

export const DRIVE_INTERVAL = 10_000;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const isDir = (dir) => fs.stat(dir).then((st) => st.isDirectory(), () => false);

// Dossiers Google Drive probables sur ce PC (Drive pour ordinateur monte « Mon Drive » sur un lecteur, G: d'habitude).
export async function driveSuggestions() {
  const home = os.homedir();
  const candidates = [];
  if (process.platform === 'win32') {
    for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF') for (const name of ['Mon Drive', 'My Drive']) candidates.push(`${letter}:\\${name}`);
  }
  for (const name of ['Google Drive/Mon Drive', 'Google Drive/My Drive', 'Mon Drive', 'My Drive', 'Google Drive']) candidates.push(path.join(home, name));
  const found = [];
  for (const dir of candidates) if (await isDir(dir)) found.push(path.join(dir, 'Lantern'));
  return [...new Set(found)].slice(0, 4);
}

// Vérifie le dossier choisi (absolu, hors du dossier de Lantern, accessible en écriture) et le crée si besoin.
async function checkDriveFolder(folder) {
  if (typeof folder !== 'string' || !folder.trim()) throw httpError(400, 'Choisis un dossier.');
  const dir = path.resolve(folder.trim());
  if (!path.isAbsolute(folder.trim())) throw httpError(400, 'Indique le chemin complet du dossier (par exemple G:\\Mon Drive\\Lantern).');
  const rel = path.relative(ROOT, dir);
  if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw httpError(400, 'Ce dossier est dans celui de Lantern : choisis un dossier de Google Drive.');
  if (!(await isDir(path.dirname(dir)))) throw httpError(400, `Le dossier ${path.dirname(dir)} est introuvable : Google Drive est-il lancé sur ce PC ?`);
  try {
    await fs.mkdir(path.join(dir, 'books'), { recursive: true });
    const probe = path.join(dir, `.lantern-test-${process.pid}`);
    await fs.writeFile(probe, 'ok');
    await fs.rm(probe, { force: true });
  } catch (err) {
    throw httpError(400, `Lantern ne peut pas écrire dans ${dir} : ${err.code || err.message}.`);
  }
  return dir;
}

async function slugsIn(dir) {
  const entries = await fs.readdir(path.join(dir, 'books'), { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory() && existsSync(path.join(dir, 'books', e.name, 'book.json'))).map((e) => e.name);
}

/**
 * Change l'endroit où vivent les livres selon le mode choisi.
 * - vers Google Drive : les livres de ce PC absents du dossier y sont copiés ; ceux déjà présents (venus d'un autre PC)
 *   sont gardés tels quels. Les livres de la copie Git restent en place, rien n'est effacé.
 * - de Google Drive vers GitHub : les livres du dossier sont recopiés dans la copie Git, pour que leurs changements
 *   apparaissent dans « Commit et push ».
 * Renvoie { copied: [livres copiés] }.
 */
export function applySyncMode(mode, folder) {
  return exclusive(async () => {
    const copied = [];
    if (mode === 'drive') {
      const dir = await checkDriveFolder(folder);
      const from = inDrive() ? null : dataRoot();
      if (from && from !== dir) {
        const there = new Set(await slugsIn(dir));
        for (const slug of await slugsIn(from)) {
          if (there.has(slug)) continue;
          await fs.cp(path.join(from, 'books', slug), path.join(dir, 'books', slug), { recursive: true, errorOnExist: false, force: false });
          copied.push(slug);
        }
      }
      setDataRoot(dir, 'drive');
      bumpGeneration();
      await rememberDrive();
      record('drive', `Livres dans le dossier ${dir}, synchronisé par Google Drive.${copied.length ? ` Livres copiés depuis ce PC : ${copied.join(', ')}.` : ''}`);
      return { folder: dir, copied };
    }
    if (inDrive()) {
      const from = dataRoot();
      const to = gitDataDir();
      for (const slug of await slugsIn(from)) {
        await fs.cp(path.join(from, 'books', slug), path.join(to, 'books', slug), { recursive: true, force: true });
        copied.push(slug);
      }
      setDataRoot(to);
      bumpGeneration();
      record('idle', '');
    }
    return { folder: null, copied };
  });
}

// À l'ouverture de Lantern : les livres sont-ils dans un dossier Google Drive ?
export async function initDataLocation() {
  const settings = await readSettings().catch(() => ({}));
  if (syncModeOf(settings) !== 'drive' || !settings.driveFolder) return;
  if (await isDir(path.join(settings.driveFolder, 'books'))) {
    setDataRoot(path.resolve(settings.driveFolder), 'drive');
    await rememberDrive();
    record('drive', `Livres dans le dossier ${settings.driveFolder}, synchronisé par Google Drive.`);
  } else {
    // Drive pas encore lancé, ou dossier déplacé : Lantern l'indique et garde les livres de la copie Git.
    record('error', `Le dossier Google Drive ${settings.driveFolder} est introuvable (Google Drive est-il lancé ?). Les livres de ce PC sont utilisés en attendant.`);
  }
}

// Empreinte du dossier des livres (taille et date de chaque fichier) : si elle change sans que Lantern ait écrit,
// c'est que Google Drive a apporté des modifications d'un autre PC, et l'interface recharge les livres.
async function fingerprint(dir) {
  const parts = [];
  const walk = async (d) => {
    const entries = await fs.readdir(d, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('~')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else {
        const st = await fs.stat(full).catch(() => null);
        if (st) parts.push(`${full}|${st.size}|${Math.round(st.mtimeMs)}`);
      }
    }
  };
  await walk(path.join(dir, 'books'));
  return parts.sort().join('\n');
}

let driveBaseline = null;
async function rememberDrive() {
  driveBaseline = inDrive() ? await fingerprint(dataRoot()) : null;
}

// Écritures de Lantern en cours ou toutes récentes : elles ne comptent pas comme des changements venus d'un autre PC.
let writing = 0;
let lastOwnWrite = 0;
export function beginOwnWrite() {
  writing++;
  lastOwnWrite = Date.now();
  return () => {
    writing = Math.max(0, writing - 1);
    lastOwnWrite = Date.now();
    if (inDrive()) rememberDrive().catch(() => {});
  };
}

let watching = false;
async function watchDrive() {
  if (!inDrive() || watching) return;
  watching = true;
  try {
    const now = await fingerprint(dataRoot());
    const own = writing > 0 || Date.now() - lastOwnWrite < 3000;
    if (driveBaseline != null && now !== driveBaseline && !own) {
      bumpGeneration();
      record('drive', `Modifications reçues par Google Drive (dossier ${dataRoot()}).`);
    }
    driveBaseline = now;
  } finally {
    watching = false;
  }
}

export { dataRoot };
