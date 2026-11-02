// Paramètres de Lantern propres à ce PC : ils ne sont pas dans le dépôt.
// Fichier : %APPDATA%\Lantern\settings.json sous Windows, ~/.config/lantern/settings.json ailleurs.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT } from './library.mjs';
import { gitIn, explainNetworkError } from './update.mjs';

const DEFAULTS = { autoUpdate: true };

export function settingsDir() {
  if (process.env.LANTERN_SETTINGS_DIR) return process.env.LANTERN_SETTINGS_DIR;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Lantern');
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
    execFile('reg', args, { windowsHide: true, timeout: 15_000 }, (err, stdout) => (err ? reject(err) : resolve(stdout))),
  );
}

export const electronExe = (root = ROOT) => path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
export const autostartCommand = (root = ROOT) => `"${electronExe(root)}" "${root}" --autostart`;

export async function getAutostart() {
  if (process.platform !== 'win32') return { available: false, enabled: false, reason: 'Disponible seulement sous Windows.' };
  if (!existsSync(electronExe())) return { available: false, enabled: false, reason: "L'application de bureau n'est pas installée (lancer « Installer Lantern »)." };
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

// --- Accès à GitHub (jeton personnel) ---

// Teste la lecture du dépôt sur GitHub avec les identifiants enregistrés pour Git.
export async function githubAccess(root = ROOT) {
  let remote;
  try {
    remote = (await gitIn(root, ['remote', 'get-url', 'origin'])).trim();
  } catch {
    return { ok: false, reason: 'no-repo', message: "Ce dossier n'est pas relié à GitHub (installation sans Git)." };
  }
  try {
    await gitIn(root, ['ls-remote', '--heads', 'origin'], { timeout: 30_000 });
    return { ok: true, remote: remote.replace(/\/\/[^@/]*@/, '//'), message: 'GitHub est accessible.' };
  } catch (err) {
    return { ok: false, remote: remote.replace(/\/\/[^@/]*@/, '//'), ...explainNetworkError(err) };
  }
}

function repoFromRemote(remote) {
  const m = /github\.com[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(remote);
  return m ? { owner: m[1], repo: m[2] } : null;
}

async function githubApi(url, token) {
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Lantern' } });
  } catch {
    throw Object.assign(new Error('Impossible de joindre GitHub : pas de connexion Internet ?'), { status: 502 });
  }
  return res;
}

// Enregistre un nouveau jeton dans le gestionnaire d'identifiants de Git (Windows : Gestionnaire d'identifiants).
export async function saveGithubToken(token, root = ROOT) {
  token = String(token || '').trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token))
    throw Object.assign(new Error('Ce texte ne ressemble pas à un jeton GitHub (il commence par « github_pat_ »).'), { status: 400 });

  const remote = (await gitIn(root, ['remote', 'get-url', 'origin']).catch(() => '')).trim();
  const target = repoFromRemote(remote);
  if (!target) throw Object.assign(new Error("Ce dossier n'est pas relié à un dépôt GitHub."), { status: 409 });

  const user = await githubApi('https://api.github.com/user', token);
  if (user.status === 401) throw Object.assign(new Error("GitHub ne reconnaît pas ce jeton (mal copié ou expiré)."), { status: 400 });
  if (!user.ok) throw Object.assign(new Error(`GitHub a répondu ${user.status}.`), { status: 502 });
  const { login } = await user.json();
  const repo = await githubApi(`https://api.github.com/repos/${target.owner}/${target.repo}`, token);
  if (!repo.ok)
    throw Object.assign(new Error(`Ce jeton n'a pas accès au dépôt ${target.owner}/${target.repo} : le choisir dans « Repository access » à la création du jeton.`), { status: 400 });

  // Sans gestionnaire d'identifiants configuré, Git garde le jeton dans un fichier du profil utilisateur.
  const helpers = (await gitIn(root, ['config', '--get-all', 'credential.helper']).catch(() => '')).trim();
  if (!helpers) await gitIn(root, ['config', 'credential.helper', 'store']);
  await gitIn(root, ['config', 'credential.https://github.com.username', login]);
  const base = `protocol=https\nhost=github.com\nusername=${login}\n`;
  await gitIn(root, ['credential', 'reject'], { input: `${base}\n` }).catch(() => {});
  await gitIn(root, ['credential', 'approve'], { input: `${base}password=${token}\n\n` });

  const access = await githubAccess(root);
  return { ...access, login };
}
