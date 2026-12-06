// Mises à jour de l'application installée : releases GitHub de Lantern, avec electron-updater.
// Réglages (Paramètres › Mises à jour, tous actifs par défaut) :
//   autoUpdate      recherche automatique : au lancement, puis toutes les `updateInterval` heures et en sortie de veille ;
//   autoDownload    téléchargement en arrière-plan dès qu'une version est trouvée (sinon bouton « Télécharger ») ;
//   installOnQuit   installation à la fermeture de Lantern (sinon seulement avec « Redémarrer pour installer »).
// Le téléchargement est différentiel (fichier .blockmap de la release) : seuls les morceaux modifiés sont reçus.
// Les releases sans latest.yml (versions 0.11 et avant, installeur Inno Setup) ne sont jamais proposées.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');
const { OWNER, REPO, githubToken } = require('./github.cjs');
const journal = require('../server/journal.cjs');

const HOUR = 3_600_000;
// Délai avant la première recherche : le démarrage de Lantern passe avant.
const FIRST_CHECK = 15_000;
// En sortie de veille, pas de nouvelle recherche si la dernière date de moins d'une demi-heure.
const RESUME_GAP = HOUR / 2;
const INTERVALS = [1, 3, 6, 12, 24];
const UNAVAILABLE = 'Les mises à jour ne concernent que Lantern installé avec son installeur.';

let status = { state: 'idle' };
let options = { autoUpdate: true, updateInterval: 6, autoDownload: true, installOnQuit: true };
let timer = null;
let lastCheckAt = 0;
let checking = null;
// Dépôt privé : le flux passe par l'API de GitHub avec le jeton de Git (voir github.cjs).
let privateFeed = false;
let feedSet = false;
let onChange = () => {};
let beforeInstall = async () => {};

const available = () => app.isPackaged;

function setStatus(next) {
  status = { ...next, at: new Date().toISOString() };
  onChange(status);
}

/** Échec d'une recherche ou d'un téléchargement : noté dans le journal avec le détail, message court dans Paramètres. */
function fail(error, extra = {}) {
  journal.warn('Mise à jour :', error);
  setStatus({ state: 'error', ...extra, message: shortMessage(error) });
}

/** Message d'erreur lisible : une ligne, sans le détail HTTP. */
function shortMessage(error) {
  const text = String(error?.message || error || 'erreur inconnue');
  if (/ERR_UPDATER_CHANNEL_FILE_NOT_FOUND|ERR_UPDATER_LATEST_VERSION_NOT_FOUND|\b404\b/.test(text))
    return 'aucune version installable n’a été trouvée sur GitHub.';
  if (/\b401\b|\b403\b/.test(text)) return 'GitHub a refusé l’accès aux releases de Lantern.';
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|net::ERR_/i.test(text))
    return 'GitHub est injoignable (connexion Internet ?).';
  const line = text.split('\n')[0].trim();
  return line.length > 160 ? `${line.slice(0, 157)}…` : line;
}

const notFound = (error) =>
  /\b404\b|ERR_UPDATER_LATEST_VERSION_NOT_FOUND|ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/.test(String(error?.message || ''));

async function useFeed(asPrivate) {
  const token = asPrivate ? await githubToken() : null;
  if (asPrivate && !token) return false;
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: OWNER,
    repo: REPO,
    releaseType: 'release',
    ...(token ? { private: true, token } : {}),
  });
  privateFeed = Boolean(token);
  feedSet = true;
  return true;
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  autoUpdater.logger = null;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.on('update-available', (info) => setStatus({ state: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => setStatus({ state: 'up-to-date' }));
  autoUpdater.on('download-progress', (p) =>
    setStatus({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }),
  );
  autoUpdater.on('update-downloaded', (info) => setStatus({ state: 'downloaded', version: info.version }));
  // Erreurs du téléchargement (celles de la recherche sont traitées par check()).
  autoUpdater.on('error', (error) => {
    if (status.state === 'available' || status.state === 'downloading') fail(error, { version: status.version });
  });
}

function applyOptions() {
  autoUpdater.autoDownload = options.autoDownload;
  autoUpdater.autoInstallOnAppQuit = options.installOnQuit;
  clearInterval(timer);
  timer = null;
  if (available() && options.autoUpdate)
    timer = setInterval(() => check().catch(() => {}), options.updateInterval * HOUR);
}

/** Réglages lus dans settings.json (au lancement, puis à chaque changement dans Paramètres). */
function configure(settings) {
  const interval = Number(settings.updateInterval);
  options = {
    autoUpdate: settings.autoUpdate !== false,
    updateInterval: INTERVALS.includes(interval) ? interval : 6,
    autoDownload: settings.autoDownload !== false,
    installOnQuit: settings.installOnQuit !== false,
  };
  if (!available()) return;
  wire();
  applyOptions();
}

/** Recherche une mise à jour (et la télécharge si autoDownload). Renvoie l'état à la fin de la recherche. */
function check() {
  if (!available()) {
    setStatus({ state: 'unavailable', message: UNAVAILABLE });
    return Promise.resolve(status);
  }
  if (['downloading', 'downloaded'].includes(status.state)) return Promise.resolve(status);
  if (checking) return checking;
  wire();
  checking = (async () => {
    lastCheckAt = Date.now();
    setStatus({ state: 'checking' });
    try {
      if (!feedSet) await useFeed(false);
      // Les erreurs du téléchargement lancé par la recherche arrivent par l'événement « error » (voir wire()).
      const run = async () => {
        const result = await autoUpdater.checkForUpdates();
        // Pas de résultat : electron-updater ne gère pas ce type d'installation (hors installeur Windows).
        if (!result) setStatus({ state: 'unavailable', message: UNAVAILABLE });
        result?.downloadPromise?.catch(() => {});
      };
      try {
        await run();
      } catch (error) {
        // Dépôt privé (versions 0.12 avant le passage en public) : nouvel essai avec le jeton de Git.
        if (!privateFeed && notFound(error) && (await useFeed(true))) await run();
        else throw error;
      }
    } catch (error) {
      fail(error);
    }
    return status;
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/** Téléchargement demandé dans Paramètres (quand autoDownload est désactivé). */
async function download() {
  if (status.state !== 'available' && status.state !== 'error') return status;
  if (!status.version) return check();
  setStatus({ state: 'downloading', version: status.version, percent: 0 });
  autoUpdater.downloadUpdate().catch((error) => fail(error, { version: status.version }));
  return status;
}

/** « Redémarrer pour installer » : derniers changements envoyés, puis installation et relance de Lantern. */
async function install() {
  if (status.state !== 'downloaded') return false;
  await beforeInstall().catch(() => {});
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
  return true;
}

/**
 * Démarre les mises à jour. `settings` : réglages de settings.json ; `hooks.onChange(status)` à chaque changement
 * d'état ; `hooks.beforeInstall()` avant l'installation demandée (dernière synchronisation des livres).
 */
function start(settings, hooks = {}) {
  onChange = hooks.onChange || onChange;
  beforeInstall = hooks.beforeInstall || beforeInstall;
  configure(settings);
  if (!available()) {
    status = { state: 'unavailable', message: UNAVAILABLE };
    return;
  }
  if (options.autoUpdate) setTimeout(() => check().catch(() => {}), FIRST_CHECK);
}

/** Sortie de veille : recherche si la dernière date d'au moins une demi-heure. */
function onResume() {
  if (available() && options.autoUpdate && Date.now() - lastCheckAt > RESUME_GAP)
    setTimeout(() => check().catch(() => {}), 10_000);
}

module.exports = {
  start,
  configure,
  check,
  download,
  install,
  onResume,
  status: () => ({ ...status, available: available(), private: privateFeed }),
  INTERVALS,
};
