// Version application de bureau : une fenêtre Electron qui affiche la même interface que le navigateur.
// Au lancement : recherche d'une mise à jour (si le réglage est actif), puis ouverture de la fenêtre.
// Une fois lancée, Lantern reste ouverte en arrière-plan : fermer la fenêtre la cache, l'icône de la zone
// de notification la rouvre. Lancée avec Windows (--autostart), elle démarre directement en arrière-plan.
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  shell,
  dialog,
  session,
  safeStorage,
  powerMonitor,
} = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '../..');
const ICON = path.join(__dirname, 'lantern.png');
const TRAY_ICON = path.join(__dirname, process.platform === 'win32' ? 'lantern.ico' : 'lantern.png');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

app.setName('Lantern');
if (process.platform === 'win32') app.setAppUserModelId('Lantern');

let win = null;
let splash = null;
let server = null;
let pendingDeps = false;
let tray = null;
let quitting = false;
// Dernière synchronisation des livres avant de quitter (fournie par le serveur une fois démarré).
let syncBeforeQuit = null;
let syncedBeforeQuit = false;

// Démarrage avec Windows : Lantern reste en arrière-plan tant que personne ne demande la fenêtre.
const background = process.argv.includes('--autostart');
let wantWindow = !background;

// Après une mise à jour, la relance reste en arrière-plan si la fenêtre est cachée (ou pas encore demandée).
const relaunchInBackground = () => (win && !win.isDestroyed() ? !win.isVisible() : !wantWindow);

// Relance l'application (nouveau code), sans refaire la recherche de mise à jour.
function relaunch() {
  const args = process.argv.slice(1).filter((a) => a !== '--skip-update' && a !== '--autostart');
  app.relaunch({ args: [...args, '--skip-update', ...(relaunchInBackground() ? ['--autostart'] : [])] });
  app.exit(0);
}

// Les composants d'Electron ont changé : l'installation se fait après la fermeture, puis Lantern se relance.
function finishUpdateAndRelaunch() {
  const args = [path.join(ROOT, 'src/server/finish-update.mjs'), '--wait', String(process.pid), '--launch'];
  if (relaunchInBackground()) args.push('--background');
  const child = spawn('node', args, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {
    dialog.showErrorBox(
      'Lantern',
      "La mise à jour n'a pas pu se terminer : Node.js est introuvable. Relancer « Installer Lantern ».",
    );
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
  splash = new BrowserWindow({
    width: 420,
    height: 130,
    frame: false,
    resizable: false,
    backgroundColor: '#0b1116',
    icon: ICON,
    show: false,
  });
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
  splash.webContents
    .executeJavaScript(`document.getElementById('s').textContent = ${JSON.stringify(text)}`)
    .catch(() => {});
}

// En arrière-plan, les messages de démarrage ne s'affichent pas : inutile de les laisser à l'écran.
const wait = (ms) => new Promise((r) => setTimeout(r, splash ? ms : 0));

// Affiche la fenêtre principale (clic sur l'icône, second lancement…). Pendant le démarrage, la fenêtre
// n'existe pas encore : la fenêtre de démarrage apparaît, puis la principale dès qu'elle est prête.
function showWindow() {
  wantWindow = true;
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  if (!splash || splash.isDestroyed()) showSplash();
  else splash.show();
}

// Icône dans la zone de notification : clic pour ouvrir la fenêtre, menu pour quitter.
function createTray() {
  let image = nativeImage.createFromPath(TRAY_ICON);
  if (image.isEmpty()) image = nativeImage.createFromPath(ICON);
  if (process.platform !== 'win32' && !image.isEmpty()) image = image.resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip('Lantern');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Ouvrir Lantern', click: showWindow },
      { type: 'separator' },
      { label: 'Quitter Lantern', click: () => app.quit() },
    ]),
  );
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

// Seuls les liens web et e-mail partent vers le navigateur : jamais file:, ni les protocoles de Windows
// (search-ms:, ms-…:) qui peuvent lancer un programme.
const OUTSIDE = new Set(['https:', 'http:', 'mailto:']);
function openOutside(url) {
  try {
    if (OUTSIDE.has(new URL(url).protocol)) shell.openExternal(url);
  } catch {
    // Adresse invalide : ignorée.
  }
}

function sameOrigin(url, origin) {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

// Permissions du navigateur intégré : seulement la copie dans le presse-papiers et le plein écran
// (mode lecture). Caméra, micro, position, notifications… sont refusés.
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fullscreen']);
function lockDownSession() {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
    callback(ALLOWED_PERMISSIONS.has(permission)),
  );
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));
}

// Aucune fenêtre ne peut intégrer de <webview> ni ouvrir de fenêtre Electron supplémentaire.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
});

async function boot() {
  lockDownSession();
  try {
    createTray();
  } catch {
    // Sans zone de notification, Lantern s'ouvre et se ferme comme une fenêtre ordinaire.
    wantWindow = true;
  }
  if (wantWindow) showSplash();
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

  // Clé de synchronisation de ce PC : chiffrée par Windows (DPAPI, liée à la session de l'utilisateur).
  const { setProtector } = await load('src/server/account.mjs');
  if (safeStorage.isEncryptionAvailable())
    setProtector({
      protect: (text) => safeStorage.encryptString(text).toString('base64'),
      unprotect: (b64) => safeStorage.decryptString(Buffer.from(b64, 'base64')),
    });

  const { startServer } = await load('src/server/index.mjs');
  const sync = await load('src/server/sync.mjs');
  syncBeforeQuit = sync.syncBeforeQuit;
  // Sortie de veille : les changements des autres PC arrivent sans attendre le prochain passage (cinq minutes).
  powerMonitor.on('resume', () => sync.syncSoon(3000));
  // Port 0 : le système choisit un port libre, pour ne pas gêner une version navigateur déjà ouverte.
  const started = await startServer(0, {
    mode: 'desktop',
    restart,
    // Paramètres : choix du dossier Google Drive ou du dossier des données avec la fenêtre de Windows.
    pickFolder: async (purpose) => {
      const result = await dialog.showOpenDialog(win, {
        title: purpose === 'data' ? 'Dossier des données de Lantern (livres)' : 'Dossier Google Drive pour les livres',
        buttonLabel: 'Choisir ce dossier',
        properties: ['openDirectory', 'createDirectory'],
      });
      return result.canceled ? null : result.filePaths[0];
    },
    // Paramètres : « Ouvrir le dossier » des données dans l'Explorateur.
    openFolder: async (dir) => {
      const error = await shell.openPath(dir);
      if (error) throw Object.assign(new Error(`Le dossier n'a pas pu être ouvert : ${error}.`), { status: 500 });
    },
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
  // Les liens externes s'ouvrent dans le navigateur habituel ; la fenêtre ne quitte jamais l'interface de Lantern.
  const appOrigin = `http://127.0.0.1:${started.port}`;
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (sameOrigin(url, appOrigin)) return;
    event.preventDefault();
    openOutside(url);
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!sameOrigin(url, appOrigin)) event.preventDefault();
  });
  // Fermer la fenêtre la remet en arrière-plan ; seul « Quitter Lantern » (icône) ou le Gestionnaire des tâches ferme l'application.
  win.on('close', (event) => {
    if (!tray || quitting) return;
    event.preventDefault();
    win.hide();
  });
  // Fermeture de session Windows : la fenêtre doit pouvoir se fermer vraiment.
  win.on('session-end', () => {
    quitting = true;
  });
  win.once('ready-to-show', () => {
    if (wantWindow) win.show();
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
    if (app.isReady()) showWindow();
    else wantWindow = true;
  });
  app
    .whenReady()
    .then(boot)
    .catch((err) => {
      dialog.showErrorBox('Lantern', `Lantern n'a pas pu démarrer :\n${err && err.stack ? err.stack : err}`);
      app.exit(1);
    });
}

// Avant de quitter : les derniers changements partent vers le service (dix secondes au plus).
app.on('before-quit', (event) => {
  quitting = true;
  if (!syncBeforeQuit || syncedBeforeQuit) return;
  event.preventDefault();
  syncedBeforeQuit = true;
  if (tray) tray.setToolTip('Lantern : envoi des derniers changements…');
  syncBeforeQuit(10_000)
    .catch(() => {})
    .finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (splash) return; // La fenêtre de démarrage se ferme avant l'ouverture de la principale.
  if (server) server.close();
  app.quit();
});
