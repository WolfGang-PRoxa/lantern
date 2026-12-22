// Paramètres de Lantern propres à ce PC : ils ne sont pas dans le dépôt.
// Fichier : %APPDATA%\Lantern\settings.json sous Windows, ~/.config/lantern/settings.json ailleurs.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT } from './library.mjs';
import i18n from './i18n.cjs';
import themes from './theme.cjs';
import { normalizeBounds, normalizePlacement, MODES } from './placement.cjs';

// Mises à jour (application installée, voir src/desktop/updater.cjs) : autoUpdate (recherche au lancement, puis toutes
// les updateInterval heures), autoDownload (téléchargement en arrière-plan), installOnQuit (installation à la fermeture),
// showWhatsNew (nouveautés affichées après une mise à jour).
// syncBooks, syncMode, driveFolder : réglages de synchronisation de Lantern 0.12 et avant ('cloud', 'drive' avec le
// dossier Google Drive driveFolder, ou 'off'). Depuis la 0.13 il n'y a plus que le service : ils ne servent qu'au
// passage d'un dossier Google Drive au service (voir retireDriveMode dans sync.mjs).
// dataFolder : dossier des données (livres) choisi dans Paramètres ; null = %LOCALAPPDATA%\\Lantern\\donnees.
const DEFAULTS = {
  autoUpdate: true,
  updateInterval: 6,
  autoDownload: true,
  installOnQuit: true,
  showWhatsNew: true,
  syncBooks: true,
  syncMode: null,
  driveFolder: null,
  dataFolder: null,
  // Langue de l'interface ('en' ou 'fr') ; null tant qu'elle n'a pas été choisie (voir initInterface).
  language: null,
  // Thème de l'interface : 'system', 'light' ou 'dark' (voir initInterface).
  theme: 'system',
  // Fenêtre à l'ouverture : { mode: 'maximized' | 'custom', bounds } (voir placement.cjs).
  window: null,
  // Fermer la fenêtre garde Lantern dans la zone de notification (sinon, Lantern se ferme ; voir initInterface).
  closeToTray: false,
};
export const UPDATE_INTERVALS = [1, 3, 6, 12, 24];

export function settingsDir() {
  if (process.env.LANTERN_SETTINGS_DIR) return process.env.LANTERN_SETTINGS_DIR;
  if (process.platform === 'win32')
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Lantern');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'lantern');
}

const settingsFile = () => path.join(settingsDir(), 'settings.json');

async function readRaw() {
  try {
    return JSON.parse(await fs.readFile(settingsFile(), 'utf-8'));
  } catch {
    return {};
  }
}

async function writeRaw(data) {
  await fs.mkdir(settingsDir(), { recursive: true });
  const tmp = settingsFile() + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  await fs.rename(tmp, settingsFile());
}

export async function readSettings() {
  return { ...DEFAULTS, ...(await readRaw()) };
}

// Modifie les réglages choisis par l'utilisateur (seulement les clés connues).
export async function writeSettingsPatch(patch) {
  const data = await readRaw();
  for (const key of Object.keys(DEFAULTS)) if (key in patch) data[key] = patch[key];
  await writeRaw(data);
  return { ...DEFAULTS, ...data };
}

// ----- Langue de l'interface -----

/** { language, chosen } : la langue affichée, et si elle a été choisie (sinon c'est celle du système). */
export async function languageView() {
  const saved = (await readRaw()).language;
  return { language: i18n.isLanguage(saved) ? saved : i18n.language(), chosen: i18n.isLanguage(saved) };
}

/** Enregistre la langue choisie (Paramètres, ou fenêtre du premier lancement) et l'applique partout. */
export async function saveLanguage(language) {
  if (!i18n.isLanguage(language))
    throw Object.assign(new Error(i18n.t('server.invalidLanguage', { language: String(language) })), { status: 400 });
  const data = await readRaw();
  data.language = language;
  await writeRaw(data);
  i18n.setLanguage(language);
  return languageView();
}

// ----- Thème de l'interface -----

/** { theme } : 'system' (suit Windows), 'light' ou 'dark'. */
export async function themeView() {
  return { theme: themes.savedTheme() };
}

/** Enregistre le thème choisi (Paramètres) et l'applique partout. */
export async function saveTheme(theme) {
  if (!themes.isTheme(theme))
    throw Object.assign(new Error(i18n.t('server.invalidTheme', { theme: String(theme) })), { status: 400 });
  const data = await readRaw();
  data.theme = theme;
  await writeRaw(data);
  themes.announceTheme(theme);
  return themeView();
}

/**
 * Au lancement : enregistre la langue, le thème et l'effet de la fermeture quand ils ne le sont pas encore. Une
 * installation existante (réglages ou préférences déjà présents) ne change pas : français avant la 0.15, interface
 * sombre avant la 0.16, fermeture qui garde Lantern en arrière-plan avant la 0.17. Une nouvelle installation suit
 * Windows, se ferme avec sa fenêtre et enregistre `language: null` : la fenêtre de choix de la langue s'ouvre jusqu'au
 * choix, même si Lantern est quitté avant. Les valeurs sont lues avant d'écrire, car c'est la présence de
 * settings.json qui distingue les deux cas.
 */
export async function initInterface() {
  const data = await readRaw();
  const newLanguage = !('language' in data) || (data.language !== null && !i18n.isLanguage(data.language));
  const newTheme = !themes.isTheme(data.theme);
  const newClose = typeof data.closeToTray !== 'boolean';
  if (newLanguage) data.language = i18n.savedLanguage();
  if (newTheme) data.theme = themes.savedTheme();
  if (newClose) data.closeToTray = i18n.existingInstall();
  if (newLanguage || newTheme || newClose) await writeRaw(data);
  i18n.setLanguage(data.language);
}

// ----- Fenêtre (application de bureau) -----

/** { mode, bounds, closeToTray } : la fenêtre à l'ouverture, et ce que fait sa fermeture. */
export async function windowSettings() {
  const settings = await readSettings();
  return { ...normalizePlacement(settings.window), closeToTray: settings.closeToTray === true };
}

/** Enregistre les réglages de la fenêtre présents dans `patch` (mode, bounds, closeToTray). */
export async function saveWindowSettings(patch) {
  const { mode, bounds } = await windowSettings();
  await writeSettingsPatch({
    window: {
      mode: MODES.includes(patch?.mode) ? patch.mode : mode,
      bounds: normalizeBounds(patch?.bounds) || bounds,
    },
    ...(typeof patch?.closeToTray === 'boolean' ? { closeToTray: patch.closeToTray } : {}),
  });
  return windowSettings();
}

// Valeurs tenues par Lantern lui-même (pas des choix de l'utilisateur) : dernière recherche de mise à jour
// (lastCheck), dernière version dont les nouveautés ont été vues (seenVersion).
export async function recordState(patch) {
  const data = await readRaw();
  for (const key of ['lastCheck', 'seenVersion']) if (key in patch) data[key] = patch[key];
  await writeRaw(data);
}

// --- Démarrage automatique avec Windows (clé « Run » de l'utilisateur, sans droits administrateur) ---

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_NAME = 'Lantern';

function reg(args) {
  return new Promise((resolve, reject) =>
    execFile('reg', args, { windowsHide: true, timeout: 15_000 }, (err, stdout) =>
      err ? reject(err) : resolve(stdout),
    ),
  );
}

// Commande lancée avec Windows : Lantern.exe pour l'application installée ; Electron suivi du dossier du code pour une
// copie de développement (« npm run desktop »). La version navigateur (node) ne peut pas se lancer avec Windows.
export function autostartCommand(root = ROOT) {
  if (!process.versions.electron) return null;
  return process.defaultApp ? `"${process.execPath}" "${root}" --autostart` : `"${process.execPath}" --autostart`;
}

export async function getAutostart() {
  if (process.platform !== 'win32')
    return { available: false, enabled: false, reason: i18n.t('settings.autostart.windowsOnly') };
  const command = autostartCommand();
  if (!command) return { available: false, enabled: false, reason: i18n.t('settings.autostart.desktopOnly') };
  try {
    const out = await reg(['query', RUN_KEY, '/v', RUN_NAME]);
    return { available: true, enabled: true, current: out.includes(command) };
  } catch {
    return { available: true, enabled: false };
  }
}

export async function setAutostart(enabled) {
  const state = await getAutostart();
  if (!state.available) throw Object.assign(new Error(state.reason), { status: 409 });
  if (enabled) await reg(['add', RUN_KEY, '/v', RUN_NAME, '/t', 'REG_SZ', '/d', autostartCommand(), '/f']);
  else if (state.enabled) await reg(['delete', RUN_KEY, '/v', RUN_NAME, '/f']);
  return getAutostart();
}

// Application installée : le lancement avec Windows, s'il est activé, est redirigé vers ce Lantern.exe (l'ancienne
// installation, copie Git lancée par electron.exe, a été remplacée par l'installeur).
export async function repairAutostart() {
  const state = await getAutostart();
  if (state.available && state.enabled && !state.current) await setAutostart(true);
}
