// Passage de l'ancienne installation à l'installeur (une seule fois, version 0.12).
//
// Jusqu'à la version 0.11, Lantern était une copie Git du dépôt dans %LOCALAPPDATA%\Programs\Lantern, mise à jour par
// Git au lancement. Cette ancienne mise à jour installe la 0.12 comme les précédentes, puis relance Lantern depuis ce
// dossier : la 0.12 s'y reconnaît (pas d'application empaquetée, dossier .git), télécharge l'installeur de la dernière
// release, vérifie son empreinte (latest.yml) et propose « Installer maintenant ».
// L'installeur (build/installer.nsh) renomme l'ancien dossier en « Lantern-ancienne-installation », retire l'entrée
// d'Inno Setup et l'ancien raccourci « Lantern (navigateur) » ; la version installée supprime ensuite ce dossier.
// Une copie de développement ailleurs (C:\Users\…\prog\lantern par exemple) n'est jamais concernée.
const { app } = require('electron');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { OWNER, REPO, githubToken, ymlField: field } = require('./github.cjs');

const programsDir = () =>
  path.join(process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local'), 'Programs');

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** Lantern tourne-t-il depuis l'ancienne installation (copie Git installée par Inno Setup) ? */
function isOldInstall(root) {
  return (
    process.platform === 'win32' &&
    !app.isPackaged &&
    samePath(root, path.join(programsDir(), 'Lantern')) &&
    fs.existsSync(path.join(root, '.git'))
  );
}

const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

// Requête à GitHub. Les fichiers des releases sont servis par une redirection vers un autre domaine : le jeton n'y
// est jamais envoyé.
async function get(url, { token, accept = 'application/vnd.github+json' } = {}) {
  const headers = { Accept: accept, 'User-Agent': 'Lantern', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(10 * 60_000) });
  if (res.status >= 300 && res.status < 400 && res.headers.get('location'))
    res = await fetch(res.headers.get('location'), {
      headers: { Accept: accept, 'User-Agent': 'Lantern' },
      signal: AbortSignal.timeout(10 * 60_000),
    });
  if (!res.ok) throw Object.assign(new Error(`GitHub a répondu ${res.status}`), { status: res.status });
  return res;
}

async function sha512Of(file) {
  const hash = createHash('sha512');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('base64');
}

/**
 * Télécharge l'installeur de la dernière release dans le dossier temporaire et vérifie son empreinte.
 * Renvoie { version, file }, ou null si la dernière release n'a pas encore d'installeur de ce type (latest.yml).
 */
async function downloadInstaller() {
  // Dépôt public : aucun jeton. Dépôt privé : celui de Git sur ce PC.
  let token = null;
  let res;
  try {
    res = await get(`${API}/releases/latest`);
  } catch (err) {
    if (err.status !== 404) throw err;
    token = await githubToken();
    if (!token) throw new Error('aucun compte GitHub enregistré pour Git sur ce PC', { cause: err });
    res = await get(`${API}/releases/latest`, { token });
  }
  const release = await res.json();
  const assets = release.assets || [];
  const channel = assets.find((a) => a.name === 'latest.yml');
  if (!channel) return null;
  const yml = await (await get(channel.url, { token, accept: 'application/octet-stream' })).text();
  const version = field(yml, 'version');
  const name = field(yml, 'path');
  const sha512 = field(yml, 'sha512');
  const exe = assets.find((a) => a.name === name);
  if (!version || !name || !sha512 || !exe || !/^Lantern-Setup-[\d.]+\.exe$/.test(name))
    throw new Error('la release ne contient pas d’installeur valide');

  const file = path.join(app.getPath('temp'), name);
  if (fs.existsSync(file) && (await sha512Of(file)) === sha512) return { version, file };
  const part = `${file}.part`;
  const body = (await get(exe.url, { token, accept: 'application/octet-stream' })).body;
  const out = fs.createWriteStream(part);
  try {
    for await (const chunk of body) if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
  } finally {
    await new Promise((r) => out.end(r));
  }
  if ((await sha512Of(part)) !== sha512) {
    fs.rmSync(part, { force: true });
    throw new Error('l’installeur téléchargé ne correspond pas à son empreinte');
  }
  fs.renameSync(part, file);
  return { version, file };
}

/** Lance l'installeur, indépendamment de Lantern qui se ferme aussitôt après. */
function runInstaller(file) {
  return new Promise((resolve, reject) => {
    // Dossier courant : celui de l'installeur, jamais celui de l'ancienne installation qu'il doit renommer.
    const child = spawn(file, [], { cwd: path.dirname(file), detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

module.exports = { isOldInstall, downloadInstaller, runInstaller };
