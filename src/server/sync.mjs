// Synchronisation des livres entre les PC, par le service de synchronisation de Lantern (Cloudflare,
// lantern.romainpiau.dev), avec une connexion par compte GitHub ou Google sur chaque PC. Les livres vivent dans le
// dossier des données (%LOCALAPPDATA%\Lantern\donnees par défaut, voir datafolder.mjs) ; chaque changement part
// quelques secondes après l'enregistrement, et ceux des autres PC arrivent au lancement, toutes les cinq minutes, au
// réveil du PC et avant de quitter (cloudsync.mjs).
//
// Jusqu'à la version 0.12, Paramètres proposait aussi un dossier Google Drive ('drive') ou aucune synchronisation
// ('off') : au premier lancement de la 0.13, les livres d'un dossier Google Drive sont recopiés dans le dossier des
// données (le dossier Drive n'est pas touché), puis le réglage disparaît (voir retireDriveMode). Jusqu'à la version
// 0.10, les livres passaient par Git.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataRoot, setDataRoot, dataDir, bumpGeneration, dataGeneration } from './paths.mjs';
import { exclusive } from './git.mjs';
import { readSettings, writeSettingsPatch } from './settings.mjs';
import { prepareDataLocation, locationView, retireGitCopy } from './datafolder.mjs';
import { readAccount, saveAccount, forgetAccount, publicAccount } from './account.mjs';
import { createClient, SERVICE_URL } from './cloudapi.mjs';
import { syncOnce } from './cloudsync.mjs';
import journal from './journal.cjs';

const MINUTE = 60_000;
export const SYNC_INTERVAL = 5 * MINUTE;
// Délai entre un enregistrement et son envoi : plusieurs enregistrements rapprochés partent ensemble.
const AFTER_WRITE = 5000;

const state = {
  status: 'idle',
  message: '',
  at: null,
  received: 0,
  sent: 0,
  conflicts: [],
  skipped: [],
  // Message affiché une fois dans Paramètres (passage d'un dossier Google Drive au service, par exemple).
  notice: null,
};

export function syncView() {
  const location = locationView();
  return {
    ...state,
    conflicts: [...new Set([...state.conflicts, ...location.conflicts])],
    generation: dataGeneration(),
    location,
  };
}

// Journal : seulement les changements d'état (une erreur qui revient toutes les cinq minutes n'est notée qu'une fois).
const LOGGED = { error: 'warn', blocked: 'warn', offline: 'info', signin: 'info' };
let logged = { status: null, message: null };
function record(status, message, extra = {}) {
  const level = LOGGED[status];
  if (level && (status !== logged.status || message !== logged.message)) {
    journal[level](`Synchronisation : ${message}`);
    logged = { status, message };
  } else if (status === 'ok' && logged.status) {
    if (logged.status !== 'signin') journal.info('Synchronisation rétablie.');
    logged = { status: null, message: null };
  }
  return Object.assign(state, { status, message, at: new Date().toISOString(), ...extra });
}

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
let idleWaiters = [];
export function beginOwnWrite() {
  writing++;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    writing = Math.max(0, writing - 1);
    if (!writing) {
      idleWaiters.forEach((r) => r());
      idleWaiters = [];
    }
    syncSoon();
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
    if (driveBlocked) {
      // Les livres sont encore dans un dossier Google Drive introuvable : rien n'est envoyé tant qu'ils ne sont pas
      // recopiés dans le dossier des données (les livres de ce PC pourraient être plus anciens).
      if (!(await retireDriveMode())) {
        record('error', driveBlocked);
        return syncView();
      }
    }
    const account = await readAccount();
    if (!account) {
      record('signin', 'Connecte-toi avec GitHub ou Google pour synchroniser tes livres entre tes PC.');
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
        else {
          journal.error('Synchronisation interrompue :', err);
          record('error', `Synchronisation impossible : ${err.message}`);
        }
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
  if (driveBlocked || !(await readAccount())) return;
  await Promise.race([syncBooks(), new Promise((r) => setTimeout(r, timeout))]);
}

// Au lancement, puis toutes les cinq minutes.
export function startSyncLoop() {
  const tick = () => {
    if (Date.now() - lastRun >= SYNC_INTERVAL - 5000) syncBooks().catch(() => {});
  };
  setTimeout(tick, 1500);
  const timer = setInterval(tick, SYNC_INTERVAL);
  timer.unref?.();
  return timer;
}

// ----- Compte (connexion avec GitHub ou Google) -----

let localPort = null;
export function setServerPort(port) {
  localPort = port;
}

const PROVIDERS = ['github', 'google'];
export const PROVIDER_NAMES = { github: 'GitHub', google: 'Google' };
const providerOf = (p) => {
  if (p === undefined || p === null) return 'github';
  if (!PROVIDERS.includes(p)) throw Object.assign(new Error('Fournisseur de connexion inconnu.'), { status: 400 });
  return p;
};

// Demande de connexion en cours : le nonce n'est connu que de ce serveur local, et le retour doit le rapporter.
// link : « Ajouter un compte… » (l'identité obtenue est rattachée au compte de ce PC, sans nouvelle clé).
let pending = null;

function newPending(link) {
  if (!localPort) throw Object.assign(new Error('Lantern démarre encore : réessaie dans un instant.'), { status: 409 });
  const nonce = crypto.randomBytes(24).toString('base64url');
  pending = { nonce, link, until: Date.now() + 10 * MINUTE };
  return nonce;
}

/** Adresse à ouvrir dans le navigateur pour se connecter avec GitHub ou Google. */
export function startSignIn({ provider, choose = false } = {}) {
  const fournisseur = providerOf(provider);
  const nonce = newPending(false);
  return {
    url: createClient().signInUrl({ port: localPort, nonce, appareil: os.hostname(), choose, fournisseur }),
  };
}

/** « Ajouter un compte Google/GitHub » : adresse de connexion qui rattache cette identité au compte de ce PC. */
export async function startLink({ provider } = {}) {
  const fournisseur = providerOf(provider);
  const c = await client();
  const nonce = newPending(true);
  return c.link({ fournisseur, port: localPort, nonce, appareil: os.hostname() }).catch((e) => {
    pending = null;
    throw asHttp(e);
  });
}

/**
 * Retour du navigateur (/api/compte/retour) : échange le code contre la clé de ce PC, puis synchronise. Pour un ajout
 * de compte, l'échange se fait avec la clé de ce PC et rattache l'identité. Renvoie { compte, linked }.
 */
export async function completeSignIn(code, nonce) {
  if (!pending || pending.until < Date.now() || typeof nonce !== 'string' || nonce !== pending.nonce)
    throw Object.assign(new Error('Cette connexion ne vient pas de ce Lantern, ou elle a expiré : relance-la.'), {
      status: 400,
    });
  const { link } = pending;
  pending = null;
  if (link) {
    const r = await (await client()).exchange(String(code || ''), nonce).catch((e) => {
      throw asHttp(e);
    });
    return { compte: r.compte, linked: true };
  }
  const r = await createClient().exchange(String(code || ''), nonce);
  await saveAccount({ jeton: r.jeton, compte: r.compte, appareil: r.appareil, service: SERVICE_URL });
  syncBooks().catch(() => {});
  return { compte: r.compte, linked: false };
}

/** Compte, identités, espace utilisé et PC connectés (lus sur le service ; hors ligne : ce que ce PC sait). */
export async function accountView() {
  const account = await readAccount();
  if (!account) return { connected: false, service: SERVICE_URL };
  try {
    const info = await createClient({ jeton: account.jeton }).account();
    // Le compte de ce PC a été fondu dans un autre (ajout de son identité depuis un autre PC) : ce PC le suit.
    if (info.compte && info.compte.id !== account.compte?.id)
      await saveAccount({ ...account, compte: { ...account.compte, ...info.compte } });
    return { connected: true, service: SERVICE_URL, ...publicAccount(account), ...info, online: true };
  } catch (err) {
    if (err.reason === 'signin') {
      await forgetAccount();
      return { connected: false, service: SERVICE_URL, message: err.message };
    }
    return { connected: true, service: SERVICE_URL, ...publicAccount(account), online: false, message: err.message };
  }
}

/** Retire une identité (compte GitHub ou Google) du compte ; jamais la dernière. */
export async function removeIdentity(id) {
  await (await client()).removeIdentity(id).catch((e) => {
    throw asHttp(e);
  });
  return accountView();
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

// ----- Dossier des données, et fin du mode Google Drive -----

const isDir = (dir) =>
  fs.stat(dir).then(
    (st) => st.isDirectory(),
    () => false,
  );

async function slugsIn(dir) {
  const entries = await fs.readdir(path.join(dir, 'books'), { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isDirectory() && existsSync(path.join(dir, 'books', e.name, 'book.json')))
    .map((e) => e.name);
}

// Fichiers d'un dossier (chemin relatif → taille), pour vérifier une copie.
async function listFiles(dir, base = dir, out = new Map()) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await listFiles(full, base, out);
    else if (e.isFile()) out.set(path.relative(base, full), (await fs.stat(full)).size);
  }
  return out;
}

// Raison pour laquelle la synchronisation attend (dossier Google Drive pas encore recopié), ou null.
let driveBlocked = null;

/**
 * Lantern 0.12 et avant (réglage « Avec un dossier Google Drive ») : les livres du dossier Drive sont recopiés dans le
 * dossier des données, en remplaçant ceux du PC (c'est Drive qui avait les versions à jour), puis vérifiés. Le dossier
 * Drive n'est ni modifié ni supprimé. Ensuite le réglage passe au service ; les livres partent à la connexion.
 * « Aucune » devient le service aussi : rien n'est envoyé tant que le PC n'est pas connecté.
 * Renvoie true si les livres sont dans le dossier des données (rien à faire, ou copie réussie).
 */
export function retireDriveMode() {
  return exclusive(async () => {
    const settings = await readSettings().catch(() => ({}));
    if (settings.syncMode === 'off' || settings.syncBooks === false || settings.syncMode === 'git')
      await writeSettingsPatch({ syncMode: 'cloud', syncBooks: true });
    if (settings.syncMode !== 'drive') {
      driveBlocked = null;
      return true;
    }
    const from = settings.driveFolder ? path.resolve(settings.driveFolder) : null;
    const to = dataDir();
    if (!to) {
      driveBlocked =
        'Le dossier des données est introuvable : les livres du dossier Google Drive ne peuvent pas y être recopiés.';
      return false;
    }
    if (!from || !(await isDir(path.join(from, 'books')))) {
      if (!from) {
        await writeSettingsPatch({ syncMode: 'cloud', syncBooks: true, driveFolder: null });
        driveBlocked = null;
        return true;
      }
      driveBlocked = `Le dossier Google Drive ${from} est introuvable (Google Drive est-il lancé ?). Lantern 0.13 ne se synchronise plus par Google Drive : lance Google Drive pour que Lantern recopie tes livres dans son dossier, puis connecte-toi au service.`;
      return false;
    }
    const copied = [];
    // L'ancienne version d'un livre du PC est mise de côté dans conflits/ avant d'être remplacée.
    const backup = path.join(to, 'conflits', `avant-google-drive-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    try {
      for (const slug of await slugsIn(from)) {
        const src = path.join(from, 'books', slug);
        const dst = path.join(to, 'books', slug);
        if (existsSync(dst)) await fs.cp(dst, path.join(backup, slug), { recursive: true, force: true });
        await fs.cp(src, dst, { recursive: true, force: true });
        const [a, b] = await Promise.all([listFiles(src), listFiles(dst)]);
        for (const [rel, size] of a)
          if (b.get(rel) !== size) throw new Error(`copie incomplète de ${slug}/${rel.split(path.sep).join('/')}`);
        copied.push(slug);
      }
    } catch (err) {
      driveBlocked = `Les livres du dossier Google Drive ${from} n'ont pas pu être recopiés dans le dossier des données (${err.code || err.message}). Lantern réessaiera au prochain lancement.`;
      return false;
    }
    await writeSettingsPatch({ syncMode: 'cloud', syncBooks: true, driveFolder: null });
    setDataRoot(to);
    bumpGeneration();
    driveBlocked = null;
    state.notice = `Lantern ne se synchronise plus par Google Drive : ${copied.length ? `tes livres (${copied.join(', ')}) ont été recopiés depuis ${from} dans le dossier des données` : `le dossier ${from} ne contenait aucun livre`}. Le dossier Google Drive n'a pas été modifié : tu pourras le supprimer quand tes livres seront sur le service. Connecte-toi avec GitHub ou Google pour les synchroniser.`;
    return true;
  });
}

/** Message de Paramètres lu : il ne s'affiche plus. */
export function dismissNotice() {
  state.notice = null;
  return syncView();
}

// À l'ouverture de Lantern : le dossier des données est trouvé (ou mis en place, ou repris d'une ancienne copie Git
// des livres), puis les livres d'un ancien dossier Google Drive y sont recopiés.
export async function initDataLocation() {
  await prepareDataLocation();
  await retireDriveMode().catch(() => {});
}

export { dataRoot };
