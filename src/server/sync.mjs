// Synchronisation des livres entre les PC.
//
// Trois façons, au choix dans Paramètres (settings.syncMode) :
// - 'cloud' (par défaut) : le service de synchronisation de Lantern (Cloudflare, lantern.romainpiau.dev), avec une
//   connexion par compte GitHub sur chaque PC. Les livres vivent dans le dossier des données (%LOCALAPPDATA%\Lantern\
//   donnees par défaut, voir datafolder.mjs) ; chaque changement part quelques secondes après l'enregistrement, et ceux
//   des autres PC arrivent au lancement, toutes les cinq minutes, au réveil du PC et avant de quitter (cloudsync.mjs).
// - 'drive' : un dossier Google Drive, que Google Drive pour ordinateur fait passer d'un PC à l'autre.
// - 'off' : aucune synchronisation.
// Jusqu'à la version 0.10, les livres passaient par Git (« Commit et push ») : le réglage 'git' vaut désormais 'cloud'.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, dataRoot, setDataRoot, inDrive, dataDir, bumpGeneration, dataGeneration } from './paths.mjs';
import { exclusive } from './git.mjs';
import { readSettings } from './settings.mjs';
import { prepareDataLocation, locationView, retireGitCopy } from './datafolder.mjs';
import { readAccount, saveAccount, forgetAccount, publicAccount } from './account.mjs';
import { createClient, SERVICE_URL } from './cloudapi.mjs';
import { syncOnce } from './cloudsync.mjs';

const MINUTE = 60_000;
export const SYNC_INTERVAL = 5 * MINUTE;
// Délai entre un enregistrement et son envoi : plusieurs enregistrements rapprochés partent ensemble.
const AFTER_WRITE = 5000;

const state = { status: 'idle', message: '', at: null, received: 0, sent: 0, conflicts: [], skipped: [] };

export function syncView() {
  const location = locationView();
  return {
    ...state,
    conflicts: [...new Set([...state.conflicts, ...location.conflicts])],
    drive: inDrive() ? dataRoot() : null,
    generation: dataGeneration(),
    location,
  };
}

// Mode choisi dans Paramètres : 'cloud' (par défaut), 'drive' (dossier Google Drive) ou 'off'.
// 'git' (versions 0.10 et avant) devient 'cloud' ; les versions 0.6.x n'avaient que l'interrupteur syncBooks.
export const syncModeOf = (settings) =>
  ['cloud', 'drive', 'off'].includes(settings.syncMode)
    ? settings.syncMode
    : settings.syncMode === 'git'
      ? 'cloud'
      : settings.syncBooks === false
        ? 'off'
        : 'cloud';

const record = (status, message, extra = {}) =>
  Object.assign(state, { status, message, at: new Date().toISOString(), ...extra });

const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

function describe(r) {
  const here = r.received + r.removedHere;
  const there = r.sent + r.removedThere;
  const parts = [];
  if (here) parts.push(`${plural(here, 'fichier')} reçu${here > 1 ? 's' : ''}`);
  if (there) parts.push(`${plural(there, 'fichier')} envoyé${there > 1 ? 's' : ''}`);
  let text = parts.length ? `${parts.join(', ')}.` : 'Les livres sont à jour.';
  if (r.conflicts.length)
    text += ` ${plural(r.conflicts.length, 'fichier')} modifié${r.conflicts.length > 1 ? 's' : ''} sur deux PC : la version de l'autre PC est gardée dans le dossier « conflits ».`;
  if (r.errors.length) text += ` ${plural(r.errors.length, 'fichier')} n'a pas pu passer : ${r.errors[0].message}`;
  if (r.skipped.length)
    text += ` ${plural(r.skipped.length, 'fichier')} ignoré${r.skipped.length > 1 ? 's' : ''} (nom refusé : ${r.skipped[0]}).`;
  return text;
}

// ----- Écritures de Lantern -----
// Une synchronisation attend la fin des écritures en cours, et les écritures attendent la fin d'une synchronisation
// (voir /api/books dans index.mjs). Chaque écriture terminée programme un envoi quelques secondes plus tard.

let writing = 0;
let lastOwnWrite = 0;
let idleWaiters = [];
export function beginOwnWrite() {
  writing++;
  lastOwnWrite = Date.now();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    writing = Math.max(0, writing - 1);
    lastOwnWrite = Date.now();
    if (!writing) {
      idleWaiters.forEach((r) => r());
      idleWaiters = [];
    }
    if (inDrive()) rememberDrive().catch(() => {});
    else syncSoon();
  };
}
const writesIdle = () => (writing ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve());

// ----- Synchronisation avec le service -----

let running = null;
let lastRun = 0;
let soonTimer = null;

/** Programme une synchronisation dans `delay` ms (les demandes rapprochées n'en font qu'une). */
export function syncSoon(delay = AFTER_WRITE) {
  if (soonTimer) clearTimeout(soonTimer);
  soonTimer = setTimeout(() => {
    soonTimer = null;
    syncBooks().catch(() => {});
  }, delay);
  soonTimer.unref?.();
}

/**
 * Envoie les changements de ce PC et reçoit ceux des autres. Ne lève pas d'erreur : l'état est décrit dans syncView().
 * `manual` : demandé depuis Paramètres (la mise en place du dossier des données est retentée si elle avait échoué).
 */
export function syncBooks({ manual = false } = {}) {
  if (running) return running.then(() => (manual ? syncBooks({ manual }) : syncView()));
  running = (async () => {
    const settings = await readSettings().catch(() => ({}));
    if (inDrive()) {
      record('drive', `Livres dans le dossier ${dataRoot()}, synchronisé par Google Drive.`);
      return syncView();
    }
    if (syncModeOf(settings) === 'off') {
      record('off', 'Synchronisation désactivée : les livres restent sur ce PC.');
      return syncView();
    }
    const account = await readAccount();
    if (!account) {
      record('signin', 'Connecte-toi avec GitHub pour synchroniser tes livres entre tes PC.');
      return syncView();
    }
    if (manual && !dataDir()) await prepareDataLocation();
    const root = dataDir();
    if (!root) {
      record('error', locationView().error || 'Le dossier des livres est introuvable : synchronisation impossible.');
      return syncView();
    }
    record('syncing', 'Synchronisation…', { at: state.at });
    await writesIdle();
    await exclusive(async () => {
      let changedHere = false;
      try {
        const result = await syncOnce({
          root,
          client: createClient({ jeton: account.jeton }),
          accountId: account.compte.id,
          onChange: () => (changedHere = true),
        });
        record(result.errors.length ? 'error' : 'ok', describe(result), {
          received: result.received + result.removedHere,
          sent: result.sent + result.removedThere,
          conflicts: result.conflicts,
          skipped: result.skipped,
        });
        // Première synchronisation complète d'une ancienne copie Git : son historique Git ne sert plus.
        if (!result.pending) await retireGitCopy(root).catch(() => {});
        if (result.retry) syncSoon(2000);
      } catch (err) {
        if (err.reason === 'signin') {
          await forgetAccount();
          record('signin', err.message);
        } else if (err.reason === 'blocked') record('blocked', err.message);
        else if (err.reason === 'offline') record('offline', err.message);
        else record('error', `Synchronisation impossible : ${err.message}`);
      } finally {
        if (changedHere) bumpGeneration();
      }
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

/** Avant de quitter : dernière synchronisation, `timeout` ms au plus. */
export async function syncBeforeQuit(timeout = 10_000) {
  if (soonTimer) clearTimeout(soonTimer);
  soonTimer = null;
  if (inDrive() || !(await readAccount())) return;
  await Promise.race([syncBooks(), new Promise((r) => setTimeout(r, timeout))]);
}

// Au lancement, puis toutes les cinq minutes. En mode Google Drive : toutes les dix secondes, Lantern regarde si Drive
// a apporté des changements.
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

// ----- Compte (connexion avec GitHub) -----

let localPort = null;
export function setServerPort(port) {
  localPort = port;
}

// Demande de connexion en cours : le nonce n'est connu que de ce serveur local, et le retour doit le rapporter.
let pending = null;

/** Adresse à ouvrir dans le navigateur pour se connecter avec GitHub. */
export function startSignIn({ choose = false } = {}) {
  if (!localPort) throw Object.assign(new Error('Lantern démarre encore : réessaie dans un instant.'), { status: 409 });
  const nonce = crypto.randomBytes(24).toString('base64url');
  pending = { nonce, until: Date.now() + 10 * MINUTE };
  return { url: createClient().signInUrl({ port: localPort, nonce, appareil: os.hostname(), choose }) };
}

/** Retour du navigateur (/api/compte/retour) : échange le code contre la clé de ce PC, puis synchronise. */
export async function completeSignIn(code, nonce) {
  if (!pending || pending.until < Date.now() || typeof nonce !== 'string' || nonce !== pending.nonce)
    throw Object.assign(new Error('Cette connexion ne vient pas de ce Lantern, ou elle a expiré : relance-la.'), {
      status: 400,
    });
  pending = null;
  const r = await createClient().exchange(String(code || ''), nonce);
  await saveAccount({ jeton: r.jeton, compte: r.compte, appareil: r.appareil, service: SERVICE_URL });
  syncBooks().catch(() => {});
  return r.compte;
}

/** Compte, espace utilisé et PC connectés (lus sur le service ; hors ligne : ce que ce PC sait). */
export async function accountView() {
  const account = await readAccount();
  if (!account) return { connected: false, service: SERVICE_URL };
  try {
    const info = await createClient({ jeton: account.jeton }).account();
    return { connected: true, service: SERVICE_URL, ...publicAccount(account), ...info, online: true };
  } catch (err) {
    if (err.reason === 'signin') {
      await forgetAccount();
      return { connected: false, service: SERVICE_URL, message: err.message };
    }
    return { connected: true, service: SERVICE_URL, ...publicAccount(account), online: false, message: err.message };
  }
}

export async function signOut() {
  const account = await readAccount();
  if (account)
    await createClient({ jeton: account.jeton })
      .signOut()
      .catch(() => {});
  await forgetAccount();
  record('signin', 'Ce PC est déconnecté : les livres restent sur ce PC, sans synchronisation.');
  return accountView();
}

async function client() {
  const account = await readAccount();
  if (!account) throw Object.assign(new Error('Pas connecté à la synchronisation.'), { status: 409 });
  return createClient({ jeton: account.jeton });
}

const asHttp = (err) => Object.assign(err, { status: err.reason === 'offline' ? 502 : err.status || 400 });

export async function removeDevice(id) {
  await (await client()).removeDevice(id).catch((e) => {
    throw asHttp(e);
  });
  return accountView();
}

export async function trashView() {
  return (await client()).trash().catch((e) => {
    throw asHttp(e);
  });
}

export async function restoreFromTrash(chemin) {
  await (await client()).restore(chemin).catch((e) => {
    throw asHttp(e);
  });
  await syncBooks();
  return trashView();
}

// ----- Synchronisation par un dossier Google Drive -----
// Les livres sont lus et écrits directement dans <dossier>/books/ ; Google Drive pour ordinateur, installé sur
// chaque PC, se charge de les faire passer de l'un à l'autre. Git ne sert plus pour les livres dans ce mode.

export const DRIVE_INTERVAL = 10_000;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const isDir = (dir) =>
  fs.stat(dir).then(
    (st) => st.isDirectory(),
    () => false,
  );

// Dossiers Google Drive probables sur ce PC (Drive pour ordinateur monte « Mon Drive » sur un lecteur, G: d'habitude).
export async function driveSuggestions() {
  const home = os.homedir();
  const candidates = [];
  if (process.platform === 'win32') {
    for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF')
      for (const name of ['Mon Drive', 'My Drive']) candidates.push(`${letter}:\\${name}`);
  }
  for (const name of ['Google Drive/Mon Drive', 'Google Drive/My Drive', 'Mon Drive', 'My Drive', 'Google Drive'])
    candidates.push(path.join(home, name));
  const found = [];
  for (const dir of candidates) if (await isDir(dir)) found.push(path.join(dir, 'Lantern'));
  return [...new Set(found)].slice(0, 4);
}

// Vérifie le dossier choisi (absolu, hors du dossier de Lantern, accessible en écriture) et le crée si besoin.
async function checkDriveFolder(folder) {
  if (typeof folder !== 'string' || !folder.trim()) throw httpError(400, 'Choisis un dossier.');
  const dir = path.resolve(folder.trim());
  if (!path.isAbsolute(folder.trim()))
    throw httpError(400, 'Indique le chemin complet du dossier (par exemple G:\\Mon Drive\\Lantern).');
  const rel = path.relative(ROOT, dir);
  if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel)))
    throw httpError(400, 'Ce dossier est dans celui de Lantern : choisis un dossier de Google Drive.');
  const copy = dataDir();
  const inCopy = copy && path.relative(copy, dir);
  if (copy && (!inCopy || (!inCopy.startsWith('..') && !path.isAbsolute(inCopy))))
    throw httpError(
      400,
      `Ce dossier est dans le dossier des données de Lantern (${copy}) : choisis un dossier de Google Drive.`,
    );
  if (!(await isDir(path.dirname(dir))))
    throw httpError(400, `Le dossier ${path.dirname(dir)} est introuvable : Google Drive est-il lancé sur ce PC ?`);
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
  return entries
    .filter((e) => e.isDirectory() && existsSync(path.join(dir, 'books', e.name, 'book.json')))
    .map((e) => e.name);
}

/**
 * Change l'endroit où vivent les livres selon le mode choisi.
 * - vers Google Drive : les livres de ce PC absents du dossier y sont copiés ; ceux déjà présents (venus d'un autre PC)
 *   sont gardés tels quels. Les livres du dossier des données restent en place, rien n'est effacé.
 * - de Google Drive vers le service (ou aucune synchronisation) : les livres du dossier Google Drive sont recopiés dans
 *   le dossier des données, d'où ils partent vers le service à la synchronisation suivante.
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
          await fs.cp(path.join(from, 'books', slug), path.join(dir, 'books', slug), {
            recursive: true,
            errorOnExist: false,
            force: false,
          });
          copied.push(slug);
        }
      }
      setDataRoot(dir, 'drive');
      bumpGeneration();
      await rememberDrive();
      record(
        'drive',
        `Livres dans le dossier ${dir}, synchronisé par Google Drive.${copied.length ? ` Livres copiés depuis ce PC : ${copied.join(', ')}.` : ''}`,
      );
      return { folder: dir, copied };
    }
    if (inDrive()) {
      const from = dataRoot();
      const to = dataDir() || ROOT;
      for (const slug of await slugsIn(from)) {
        await fs.cp(path.join(from, 'books', slug), path.join(to, 'books', slug), { recursive: true, force: true });
        copied.push(slug);
      }
      setDataRoot(to, 'data');
      bumpGeneration();
      record('idle', '');
      if (mode === 'cloud') syncSoon(500);
    }
    return { folder: null, copied };
  });
}

// À l'ouverture de Lantern : les livres sont-ils dans un dossier Google Drive ?
// Au passage, le dossier des données est trouvé (ou mis en place, ou repris d'une ancienne copie Git des livres).
export async function initDataLocation() {
  await prepareDataLocation();
  const settings = await readSettings().catch(() => ({}));
  if (syncModeOf(settings) !== 'drive' || !settings.driveFolder) return;
  if (await isDir(path.join(settings.driveFolder, 'books'))) {
    setDataRoot(path.resolve(settings.driveFolder), 'drive');
    await rememberDrive();
    record('drive', `Livres dans le dossier ${settings.driveFolder}, synchronisé par Google Drive.`);
  } else {
    // Drive pas encore lancé, ou dossier déplacé : Lantern l'indique et garde les livres du dossier des données.
    record(
      'error',
      `Le dossier Google Drive ${settings.driveFolder} est introuvable (Google Drive est-il lancé ?). Les livres de ce PC sont utilisés en attendant.`,
    );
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

// Les écritures de Lantern en cours ou toutes récentes (beginOwnWrite) ne comptent pas comme des changements venus
// d'un autre PC.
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
