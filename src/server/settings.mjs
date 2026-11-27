// Paramètres de Lantern propres à ce PC : ils ne sont pas dans le dépôt.
// Fichier : %APPDATA%\Lantern\settings.json sous Windows, ~/.config/lantern/settings.json ailleurs.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT } from './library.mjs';
import { dataDir } from './paths.mjs';
import { gitIn, explainNetworkError } from './update.mjs';

// syncBooks : les livres passent d'un PC à l'autre sans attendre une release (voir sync.mjs).
// syncMode : 'git' (GitHub), 'drive' (dossier Google Drive driveFolder) ou 'off' (remplace syncBooks, gardé pour 0.6.x).
// dataFolder : dossier des données (copie des livres) choisi dans Paramètres ; null = %LOCALAPPDATA%\\Lantern\\donnees.
const DEFAULTS = { autoUpdate: true, syncBooks: true, syncMode: null, driveFolder: null, dataFolder: null };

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

// Garde une trace de la dernière vérification et de la dernière mise à jour, affichées dans Paramètres.
export async function recordUpdate(result) {
  const data = await readRaw();
  const at = new Date().toISOString();
  data.lastCheck = { at, status: result.status, message: result.message };
  if (result.status === 'updated') data.lastUpdate = { at, commits: result.commits.slice(0, 10) };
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

export const electronExe = (root = ROOT) => path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
export const autostartCommand = (root = ROOT) => `"${electronExe(root)}" "${root}" --autostart`;

export async function getAutostart() {
  if (process.platform !== 'win32')
    return { available: false, enabled: false, reason: 'Disponible seulement sous Windows.' };
  if (!existsSync(electronExe()))
    return {
      available: false,
      enabled: false,
      reason: "L'application de bureau n'est pas installée (lancer « Installer Lantern »).",
    };
  try {
    const out = await reg(['query', RUN_KEY, '/v', RUN_NAME]);
    return { available: true, enabled: true, current: out.includes(electronExe()) };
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

// --- Connexion à GitHub (compte GitHub, par le navigateur) ---
// Lantern s'appuie sur Git Credential Manager, fourni avec Git pour Windows : il ouvre la page de connexion de GitHub
// dans le navigateur, puis garde l'accès dans le Gestionnaire d'identifiants de Windows. Aucun jeton à créer.

const USERNAME_KEY = 'credential.https://github.com.username';
const cleanRemote = (remote) => remote.replace(/\/\/[^@/]*@/, '//');

function parseCredential(out) {
  const data = {};
  for (const line of out.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) data[line.slice(0, i)] = line.slice(i + 1);
  }
  return data;
}

const credentialInput = (username) => `protocol=https\nhost=github.com\n${username ? `username=${username}\n` : ''}\n`;
const configuredUsername = (root) =>
  gitIn(root, ['config', '--get', USERNAME_KEY]).then(
    (o) => o.trim(),
    () => '',
  );

// Identifiants GitHub déjà enregistrés pour Git (sans jamais ouvrir de fenêtre).
async function storedCredential(root) {
  try {
    const out = await gitIn(root, ['credential', 'fill'], {
      input: credentialInput(await configuredUsername(root)),
      timeout: 15_000,
    });
    const cred = parseCredential(out);
    return cred.password ? cred : null;
  } catch {
    return null;
  }
}

// Compte GitHub correspondant aux identifiants enregistrés.
async function accountOf(cred) {
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${cred.password}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Lantern',
      },
    });
    if (res.status === 401) return { valid: false };
    if (!res.ok) return { valid: true, login: cred.username || null };
    return { valid: true, login: (await res.json()).login };
  } catch {
    return { valid: true, login: cred.username || null }; // Hors connexion : on ne peut pas vérifier.
  }
}

async function credentialManagerAvailable(root) {
  try {
    await gitIn(root, ['credential-manager', '--version'], { timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

// État de la connexion : compte connecté, et accès au dépôt de Lantern.
export async function githubAccess(root = ROOT) {
  let remote;
  try {
    remote = (await gitIn(root, ['remote', 'get-url', 'origin'])).trim();
  } catch {
    return {
      ok: false,
      connected: false,
      canSignIn: false,
      reason: 'no-repo',
      message: "Ce dossier n'est pas relié à GitHub (installation sans Git).",
    };
  }
  const [cred, canSignIn] = await Promise.all([storedCredential(root), credentialManagerAvailable(root)]);
  const account = cred ? await accountOf(cred) : { valid: false };
  const base = { remote: cleanRemote(remote), connected: account.valid, login: account.login || null, canSignIn };
  if (!account.valid)
    return {
      ...base,
      ok: false,
      reason: 'auth',
      message: cred ? 'La connexion à GitHub a expiré : se reconnecter.' : 'Pas connecté à GitHub.',
    };
  try {
    await gitIn(root, ['ls-remote', '--heads', 'origin'], { timeout: 30_000 });
    return { ...base, ok: true, message: `Connecté à GitHub${account.login ? ` : ${account.login}` : ''}.` };
  } catch (err) {
    const { reason, message } = explainNetworkError(err);
    return {
      ...base,
      ok: false,
      reason,
      message:
        reason === 'auth'
          ? `Le compte ${account.login || 'connecté'} n'a pas accès au dépôt de Lantern : se connecter avec un autre compte.`
          : message,
    };
  }
}

async function forgetCredential(root) {
  const username = await configuredUsername(root);
  const cred = await storedCredential(root);
  const input = credentialInput(username || cred?.username);
  await gitIn(root, ['credential', 'reject'], { input }).catch(() => {});
  await gitIn(root, ['config', '--unset', USERNAME_KEY]).catch(() => {});
  await alsoInDataCopy(['config', '--unset-all', USERNAME_KEY]);
}

// La copie des livres (dossier des données) a ses propres réglages Git : la connexion y est reportée.
async function alsoInDataCopy(args) {
  const dir = dataDir();
  if (dir && existsSync(path.join(dir, '.git')) && dir !== ROOT) await gitIn(dir, args).catch(() => {});
}

// Connexion : Git Credential Manager ouvre la page de connexion de GitHub dans le navigateur.
// La promesse se termine quand la connexion est faite (ou abandonnée, ou après 5 minutes).
let signingIn = null;
export function githubSignIn(root = ROOT) {
  if (signingIn) return signingIn;
  signingIn = (async () => {
    if (!(await credentialManagerAvailable(root)))
      throw Object.assign(
        new Error(
          'Git Credential Manager est introuvable : réinstaller Git pour Windows (options par défaut), puis réessayer.',
        ),
        { status: 409 },
      );
    const helpers = (await gitIn(root, ['config', '--get-all', 'credential.helper']).catch(() => '')).trim();
    if (!/manager/.test(helpers)) await gitIn(root, ['config', '--add', 'credential.helper', 'manager']);
    const dir = dataDir();
    if (
      dir &&
      dir !== ROOT &&
      !/manager/.test(await gitIn(dir, ['config', '--get-all', 'credential.helper']).catch(() => ''))
    )
      await alsoInDataCopy(['config', '--add', 'credential.helper', 'manager']);

    await forgetCredential(root);
    try {
      await gitIn(root, ['ls-remote', '--heads', 'origin'], {
        timeout: 5 * 60_000,
        env: { GCM_INTERACTIVE: 'auto', GCM_GITHUB_AUTHMODES: 'browser', GIT_TERMINAL_PROMPT: '1' },
      });
    } catch (err) {
      const { reason, message } = explainNetworkError(err);
      if (reason === 'auth')
        throw Object.assign(
          new Error("La connexion à GitHub n'a pas abouti (fenêtre fermée, ou compte sans accès au dépôt)."),
          { status: 400 },
        );
      throw Object.assign(new Error(message), { status: 502 });
    }
    const cred = await storedCredential(root);
    const account = cred ? await accountOf(cred) : null;
    if (account?.login) {
      await gitIn(root, ['config', USERNAME_KEY, account.login]);
      await alsoInDataCopy(['config', USERNAME_KEY, account.login]);
    }
    return githubAccess(root);
  })().finally(() => {
    signingIn = null;
  });
  return signingIn;
}

export async function githubSignOut(root = ROOT) {
  await forgetCredential(root);
  return githubAccess(root);
}
