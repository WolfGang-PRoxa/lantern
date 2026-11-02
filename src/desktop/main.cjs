// Version application de bureau : une fenêtre Electron qui affiche la même interface que le navigateur.
// Au lancement : recherche d'une mise à jour (si le réglage est actif), puis ouverture de la fenêtre.
const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '../..');
const ICON = path.join(__dirname, 'lantern.png');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

app.setName('Lantern');
if (process.platform === 'win32') app.setAppUserModelId('Lantern');

let win = null;
let splash = null;
let server = null;
let pendingDeps = false;

// Relance l'application (nouveau code), sans refaire la recherche de mise à jour.
function relaunch() {
  const args = process.argv.slice(1).filter((a) => a !== '--skip-update' && a !== '--autostart');
  app.relaunch({ args: [...args, '--skip-update'] });
  app.exit(0);
}

// Les composants d'Electron ont changé : l'installation se fait après la fermeture, puis Lantern se relance.
function finishUpdateAndRelaunch() {
  const child = spawn('node', [path.join(ROOT, 'src/server/finish-update.mjs'), '--wait', String(process.pid), '--launch'], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {
    dialog.showErrorBox('Lantern', "La mise à jour n'a pas pu se terminer : Node.js est introuvable. Relancer « Installer Lantern ».");
  });
  child.unref();
  setTimeout(() => app.exit(0), 500);
}

function restart() {
  if (pendingDeps) finishUpdateAndRelaunch();
  else relaunch();
}

const SPLASH = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#0b1116;color:#dce6ec;font:14px system-ui,'Segoe UI',sans-serif;-webkit-app-region:drag}
body{display:flex;flex-direction:column;justify-content:center;padding:0 28px;gap:8px}
b{font-size:18px;letter-spacing:.04em;display:flex;align-items:center;gap:10px}b img{width:32px;height:32px}#s{color:#8ea2ae}
</style><b><img src="ICON" alt=""> Lantern</b><div id="s">Démarrage…</div>`;

function showSplash() {
  splash = new BrowserWindow({ width: 420, height: 130, frame: false, resizable: false, backgroundColor: '#0b1116', icon: ICON, show: false });
  let icon = '';
  try {
    icon = `data:image/png;base64,${fs.readFileSync(ICON).toString('base64')}`;
  } catch {
    // Sans icône, la fenêtre de démarrage reste lisible.
  }
  splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPLASH.replace('ICON', icon))}`);
  splash.once('ready-to-show', () => splash && splash.show());
}

function setSplash(text) {
  if (!splash || splash.isDestroyed()) return;
  splash.webContents.executeJavaScript(`document.getElementById('s').textContent = ${JSON.stringify(text)}`).catch(() => {});
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot() {
  showSplash();
  const { readSettings, recordUpdate } = await load('src/server/settings.mjs');
  const { updateLantern, prepare } = await load('src/server/update.mjs');

  if (!process.argv.includes('--skip-update') && (await readSettings()).autoUpdate) {
    const result = await updateLantern({ log: setSplash, fetchTimeout: 20_000 });
    await recordUpdate(result).catch(() => {});
    if (result.depsPending) {
      setSplash('Installation des nouveaux composants : Lantern va se relancer (une à deux minutes)…');
      await wait(2500);
      return finishUpdateAndRelaunch();
    }
    // Le code déjà chargé (serveur, fenêtre) a changé : on relance pour utiliser la nouvelle version.
    if (result.status === 'updated' && (result.needs.server || result.needs.desktop)) return relaunch();
    if (result.status !== 'up-to-date' && result.status !== 'updated') {
      setSplash(result.message);
      await wait(result.status === 'offline' ? 1200 : 3500);
    }
  } else {
    const done = await prepare({ log: setSplash });
    if (done.depsPending) return finishUpdateAndRelaunch();
    if (done.error) {
      setSplash(done.error);
      await wait(3500);
    }
  }

  const { startServer } = await load('src/server/index.mjs');
  // Port 0 : le système choisit un port libre, pour ne pas gêner une version navigateur déjà ouverte.
  const started = await startServer(0, {
    mode: 'desktop',
    restart,
    onUpdated: (result) => {
      if (result.depsPending) pendingDeps = true;
    },
  });
  server = started.server;

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#0b1116',
    title: 'Lantern',
    icon: ICON,
    autoHideMenuBar: true,
    show: false,
  });
  // Les liens externes s'ouvrent dans le navigateur habituel.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.once('ready-to-show', () => {
    win.show();
    if (splash && !splash.isDestroyed()) splash.close();
    splash = null;
  });
  await win.loadURL(`http://127.0.0.1:${started.port}`);
}

// Une seule fenêtre Lantern à la fois : un second lancement remet la fenêtre existante au premier plan.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = win || splash;
    if (!w || w.isDestroyed()) return;
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  });
  app.whenReady().then(boot).catch((err) => {
    dialog.showErrorBox('Lantern', `Lantern n'a pas pu démarrer :\n${err && err.stack ? err.stack : err}`);
    app.exit(1);
  });
}

app.on('window-all-closed', () => {
  if (splash) return; // La fenêtre de démarrage se ferme avant l'ouverture de la principale.
  if (server) server.close();
  app.quit();
});
