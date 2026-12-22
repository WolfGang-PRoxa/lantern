// Application de bureau : une fenêtre Electron qui affiche l'interface servie par le serveur local de Lantern.
// Une fois lancée, Lantern reste ouverte en arrière-plan : fermer la fenêtre la cache, l'icône de la zone
// de notification la rouvre (ou ouvre l'interface dans le navigateur). Lancée avec Windows (--autostart), elle
// démarre directement en arrière-plan.
// Application installée (installeur NSIS, electron-builder) : mises à jour par les releases GitHub (updater.cjs).
// Ancienne installation (copie Git, 0.11 et avant) : passage à l'installeur (bridge.cjs).
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  dialog,
  session,
  safeStorage,
  powerMonitor,
  screen,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const bridge = require('./bridge.cjs');
// Journal d'erreurs (%APPDATA%\Lantern\logs\lantern.log) : chargé en premier pour noter toute erreur non prévue.
const journal = require('../server/journal.cjs');
// Langue de l'interface (menus de l'icône, boîtes de dialogue) : la même que celle de la fenêtre.
const i18n = require('../server/i18n.cjs');

const { t } = i18n;
// Thème de l'interface (Selon Windows, clair ou sombre) : fond des fenêtres et barre de titre.
const themes = require('../server/theme.cjs');
const placement = require('../server/placement.cjs');
const { windowShortcutFor } = require('./keys.cjs');
const { createShortcut } = require('./shortcuts.cjs');

const ROOT = path.resolve(__dirname, '../..');
const ICON = path.join(__dirname, 'lantern.png');
const TRAY_ICON = path.join(__dirname, process.platform === 'win32' ? 'lantern.ico' : 'lantern.png');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

app.setName('Lantern');

// Erreur non prévue du processus principal : notée dans le journal ; Lantern continue et prévient une fois.
let warnedFatal = false;
journal.captureProcess(process, {
  onFatal: () => {
    if (warnedFatal || !app.isReady()) return;
    warnedFatal = true;
    dialog
      .showMessageBox({
        type: 'error',
        title: 'Lantern',
        message: t('desktop.fatal.title'),
        detail: t('desktop.fatal.detail', { log: journal.logFile() }),
        buttons: ['OK', t('errors.openLog')],
        defaultId: 0,
        noLink: true,
      })
      .then(({ response }) => response === 1 && shell.openPath(journal.logFile()))
      .catch(() => {});
  },
});
if (process.platform === 'win32') app.setAppUserModelId('Lantern');

let win = null;
let splash = null;
let server = null;
let serverUrl = null;
let tray = null;
// Mises à jour : seulement pour l'application installée (electron-updater n'est pas chargé dans une copie du code).
const updater = app.isPackaged ? require('./updater.cjs') : null;
let quitting = false;
let relaunching = false;
// Dernière synchronisation des livres avant de quitter (fournie par le serveur une fois démarré).
let syncBeforeQuit = null;
let syncedBeforeQuit = false;

// Démarrage avec Windows : Lantern reste en arrière-plan tant que personne ne demande la fenêtre.
const background = process.argv.includes('--autostart');
let wantWindow = !background;
// Réglages de la fenêtre (Paramètres › Fenêtre) : { mode, bounds, closeToTray }, lus au démarrage.
let windowSettings = null;

const SPLASH = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:BACKGROUND;color:TEXT;font:14px system-ui,'Segoe UI',sans-serif;-webkit-app-region:drag}
body{display:flex;flex-direction:column;justify-content:center;padding:0 28px;gap:8px}
b{font-size:18px;letter-spacing:.04em;display:flex;align-items:center;gap:10px}b img{width:32px;height:32px}#s{color:MUTED}
</style><b><img src="ICON" alt=""> Lantern</b><div id="s">STARTING</div>`;

// Couleurs des fenêtres, selon le thème choisi et le mode de Windows.
const windowColors = () => themes.WINDOW_COLORS[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];

function showSplash() {
  const colors = windowColors();
  splash = new BrowserWindow({
    width: 420,
    height: 130,
    frame: false,
    resizable: false,
    backgroundColor: colors.background,
    icon: ICON,
    show: false,
  });
  let icon = '';
  try {
    icon = `data:image/png;base64,${fs.readFileSync(ICON).toString('base64')}`;
  } catch {
    // Sans icône, la fenêtre de démarrage reste lisible.
  }
  const html = SPLASH.replace('BACKGROUND', colors.background)
    .replace('TEXT', colors.text)
    .replace('MUTED', colors.muted)
    .replace('ICON', icon)
    .replace('STARTING', t('desktop.starting'));
  splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  splash.once('ready-to-show', () => splash && splash.show());
}

// Affiche la fenêtre principale (clic sur l'icône, second lancement…). Pendant le démarrage, la fenêtre
// n'existe pas encore : la fenêtre de démarrage apparaît, puis la principale dès qu'elle est prête.
function showWindow() {
  wantWindow = true;
  if (win && !win.isDestroyed()) {
    if (!win.isVisible()) placeWindow();
    else if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  if (!splash || splash.isDestroyed()) showSplash();
  else splash.show();
}

// Les écrans et la fenêtre actuelle, pour le plan de Paramètres › Fenêtre.
function windowState() {
  const primary = screen.getPrimaryDisplay().id;
  return {
    displays: screen
      .getAllDisplays()
      .map(({ id, bounds }, i) => ({ id, index: i + 1, primary: id === primary, bounds })),
    current: win.getNormalBounds(),
    min: placement.MIN_SIZE,
  };
}

// Emplacement choisi pour la fenêtre, ou null si elle s'ouvre agrandie sur l'écran principal.
const chosenBounds = () =>
  placement.customBounds(
    windowSettings,
    screen.getAllDisplays().map((display) => display.workArea),
  );
const largeBounds = () => placement.centeredBounds(screen.getPrimaryDisplay().workArea);

// Place la fenêtre selon le réglage avant de l'afficher : au lancement, et quand elle revient de la zone de
// notification. Une fenêtre déjà affichée ou réduite dans la barre des tâches revient devant sans bouger.
function placeWindow() {
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMinimized()) win.restore();
  if (win.isMaximized()) win.unmaximize();
  const bounds = chosenBounds();
  win.setBounds(bounds || largeBounds());
  if (!bounds) win.maximize();
}

const ZOOM = { min: -3, max: 5, step: 0.5 };
function runWindowShortcut(shortcut) {
  const { webContents } = win;
  if (shortcut === 'close') win.close();
  else if (shortcut === 'zoomReset') webContents.setZoomLevel(0);
  else {
    const level = webContents.getZoomLevel() + (shortcut === 'zoomIn' ? ZOOM.step : -ZOOM.step);
    webContents.setZoomLevel(Math.min(ZOOM.max, Math.max(ZOOM.min, level)));
  }
}

// Ouvre l'interface dans le navigateur habituel (même serveur, mêmes livres que la fenêtre).
function openInBrowser() {
  if (serverUrl) shell.openExternal(serverUrl);
}

function trayMenu() {
  const update = updater ? updater.status() : null;
  return Menu.buildFromTemplate([
    { label: t('desktop.tray.open'), click: showWindow },
    { label: t('settings.startup.browser.open'), click: openInBrowser, enabled: Boolean(serverUrl) },
    ...(update && update.state === 'downloaded'
      ? [
          { type: 'separator' },
          {
            label: t('desktop.tray.restart', { version: update.version }),
            click: () => updater.install().catch(() => {}),
          },
        ]
      : []),
    { type: 'separator' },
    { label: t('desktop.tray.quit'), click: () => app.quit() },
  ]);
}

function refreshTray() {
  if (tray && !tray.isDestroyed()) tray.setContextMenu(trayMenu());
}
// Langue changée dans Paramètres : le menu de l'icône suit.
i18n.onChange(refreshTray);

// Thème changé dans Paramètres : la barre de titre et prefers-color-scheme suivent. Le fond de la fenêtre suit aussi
// le mode de Windows quand il change.
themes.onThemeChange((theme) => {
  nativeTheme.themeSource = theme;
});
nativeTheme.on('updated', () => {
  if (win && !win.isDestroyed()) win.setBackgroundColor(windowColors().background);
});

// Icône dans la zone de notification : clic pour ouvrir la fenêtre, menu pour le navigateur, la mise à jour, quitter.
function createTray() {
  let image = nativeImage.createFromPath(TRAY_ICON);
  if (image.isEmpty()) image = nativeImage.createFromPath(ICON);
  if (process.platform !== 'win32' && !image.isEmpty()) image = image.resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip('Lantern');
  tray.setContextMenu(trayMenu());
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

// L'icône est là quand Lantern peut tourner sans fenêtre : option « Garder Lantern dans la zone de notification », ou
// démarrage avec Windows. Renvoie faux si Windows refuse l'icône.
function applyTray() {
  const needed = background || windowSettings.closeToTray;
  if (!needed) {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
    return true;
  }
  try {
    if (!tray) createTray();
    return true;
  } catch {
    return false;
  }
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
app.on('child-process-gone', (_e, details) => {
  if (details.reason !== 'clean-exit')
    journal.warn(t('log.processGone', { type: details.type, reason: details.reason }));
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  // Fenêtre plantée ou figée : notée dans le journal.
  contents.on('render-process-gone', (_e, details) =>
    journal.error(t('log.windowGone', { reason: details.reason, code: details.exitCode })),
  );
  contents.on('unresponsive', () => journal.warn(t('log.unresponsive')));
  contents.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) journal.error(t('log.pageNotLoaded', { description, code, url }));
  });
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
});

async function boot() {
  lockDownSession();
  nativeTheme.themeSource = themes.savedTheme();
  const {
    readSettings,
    recordState,
    repairAutostart,
    initInterface,
    windowSettings: readWindowSettings,
  } = await load('src/server/settings.mjs');
  await initInterface().catch((err) => journal.warn(t('log.interfaceNotRead'), err));
  const settings = await readSettings();
  windowSettings = await readWindowSettings();
  // Sans zone de notification, Lantern s'ouvre et se ferme comme une fenêtre ordinaire.
  if (!applyTray()) wantWindow = true;
  if (wantWindow) showSplash();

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
  powerMonitor.on('resume', () => {
    sync.syncSoon(3000);
    updater?.onResume();
  });
  // Port 0 : le système choisit un port libre, pour ne pas gêner une version navigateur déjà ouverte.
  const started = await startServer(0, {
    mode: 'desktop',
    updater,
    openInBrowser: async () => openInBrowser(),
    // Raccourcis Bureau et menu Démarrer : application installée, sous Windows.
    createShortcut:
      app.isPackaged && process.platform === 'win32'
        ? (place) => createShortcut(place, { folder: (name) => app.getPath(name), shell, target: process.execPath })
        : undefined,
    windowState,
    windowSaved: (saved) => {
      windowSettings = saved;
      applyTray();
    },
    // Paramètres : choix du dossier des données avec la fenêtre de Windows.
    pickFolder: async () => {
      const result = await dialog.showOpenDialog(win, {
        title: t('desktop.pickFolder.title'),
        buttonLabel: t('desktop.pickFolder.button'),
        properties: ['openDirectory', 'createDirectory'],
      });
      return result.canceled ? null : result.filePaths[0];
    },
    // Paramètres : « Ouvrir le dossier » des données dans l'Explorateur.
    openFolder: async (dir) => {
      const error = await shell.openPath(dir);
      if (error) throw Object.assign(new Error(t('desktop.openFailed', { dir, error })), { status: 500 });
    },
  });
  server = started.server;
  serverUrl = `http://127.0.0.1:${started.port}`;
  refreshTray();

  win = new BrowserWindow({
    ...(chosenBounds() || largeBounds()),
    backgroundColor: windowColors().background,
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
  win.webContents.on('before-input-event', (event, input) => {
    const shortcut = windowShortcutFor(input);
    if (!shortcut) return;
    event.preventDefault();
    runWindowShortcut(shortcut);
  });
  // Option « Garder Lantern dans la zone de notification » : fermer la fenêtre la cache, et « Quitter Lantern » (icône)
  // ferme l'application. Sinon, fermer la fenêtre quitte Lantern : elle disparaît tout de suite, et Lantern s'arrête une
  // fois le texte en attente enregistré et envoyé (before-quit).
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (!tray || !windowSettings.closeToTray) app.quit();
  });
  // Fermeture de session Windows : la fenêtre doit pouvoir se fermer vraiment.
  win.on('session-end', () => {
    quitting = true;
  });
  win.once('ready-to-show', () => {
    if (wantWindow && !win.isVisible()) {
      placeWindow();
      win.show();
    }
    if (splash && !splash.isDestroyed()) splash.close();
    splash = null;
  });
  await win.loadURL(serverUrl);

  if (updater) {
    let previous = null;
    updater.start(settings, {
      onChange: (status) => {
        refreshTray();
        // Résultat d'une recherche (automatique ou demandée) : gardé pour Paramètres.
        if (previous === 'checking' && ['up-to-date', 'available', 'downloading', 'error'].includes(status.state))
          recordState({
            lastCheck: { at: status.at, state: status.state, version: status.version, message: status.message },
          }).catch(() => {});
        previous = status.state;
      },
      beforeInstall: () => finalSync(),
    });
    repairAutostart().catch(() => {});
    setTimeout(() => removeOldInstall().catch(() => {}), 30_000);
  } else if (bridge.isOldInstall(ROOT)) {
    offerInstaller().catch(() => {});
  }
}

// Texte tapé juste avant de quitter : la page l'enregistre avant l'envoi (src/client/autosave.ts), trois secondes au plus.
function savePendingText() {
  if (!win || win.isDestroyed()) return Promise.resolve();
  const saved = win.webContents.executeJavaScript('window.lanternFlush?.()').catch(() => {});
  return Promise.race([saved, new Promise((resolve) => setTimeout(resolve, 3000))]);
}

// Dernier enregistrement et dernière synchronisation des livres avant de quitter (dix secondes au plus pour l'envoi),
// une seule fois.
async function finalSync() {
  if (!syncBeforeQuit || syncedBeforeQuit) return;
  syncedBeforeQuit = true;
  await savePendingText();
  if (tray) tray.setToolTip(t('desktop.tray.sending'));
  await syncBeforeQuit(10_000).catch(() => {});
}

// Application installée : l'ancienne installation renommée par l'installeur (copie Git, 0.11 et avant) est supprimée,
// sauf si elle contient encore des livres d'une version 0.7 ou plus ancienne (.lantern-livres).
async function removeOldInstall() {
  const programs = path.join(
    process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local'),
    'Programs',
  );
  for (const name of await fs.promises.readdir(programs).catch(() => [])) {
    if (!/^Lantern-ancienne-installation(-\d+)?$/.test(name)) continue;
    const dir = path.join(programs, name);
    if (fs.existsSync(path.join(dir, '.lantern-livres'))) continue;
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

// Ancienne installation : l'installeur de la dernière release est téléchargé (empreinte vérifiée), puis proposé
// quand la fenêtre est affichée. « Plus tard » : Lantern continue normalement et le propose au prochain lancement.
async function offerInstaller() {
  let installer;
  try {
    installer = await bridge.downloadInstaller();
  } catch (err) {
    journal.warn(t('log.installerNotDownloaded'), err);
    return;
  }
  if (!installer) return;
  if (!win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
  const { response } = await dialog.showMessageBox(win, {
    type: 'info',
    title: 'Lantern',
    message: t('desktop.installer.title', { version: installer.version }),
    detail: t('desktop.installer.detail'),
    buttons: [t('desktop.installer.now'), t('desktop.installer.later')],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (response !== 0) return;
  await finalSync();
  try {
    await bridge.runInstaller(installer.file);
  } catch (err) {
    journal.error(t('log.installerNotStarted'), err);
    dialog.showErrorBox('Lantern', t('desktop.installer.failed', { error: err.message, file: installer.file }));
    // Lantern continue : la synchronisation avant de quitter reste à faire.
    syncedBeforeQuit = false;
    if (tray) tray.setToolTip('Lantern');
    return;
  }
  quitting = true;
  if (server) server.close();
  app.exit(0);
}

// Une seule fenêtre Lantern à la fois : un second lancement remet la fenêtre existante au premier plan.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Fenêtre fermée puis Lantern relancé pendant le dernier envoi des livres : il redémarre, fenêtre affichée, une
    // fois fermé.
    if (quitting) {
      if (!relaunching) app.relaunch({ args: process.argv.slice(1).filter((arg) => arg !== '--autostart') });
      relaunching = true;
      return;
    }
    if (app.isReady()) showWindow();
    else wantWindow = true;
  });
  app
    .whenReady()
    .then(boot)
    .catch((err) => {
      journal.error(t('log.startFailed'), err);
      dialog.showErrorBox(
        'Lantern',
        t('desktop.startFailed', { error: (err && err.message) || err, log: journal.logFile() }),
      );
      app.exit(1);
    });
}

// Avant de quitter : les derniers changements partent vers le service (dix secondes au plus).
app.on('before-quit', (event) => {
  quitting = true;
  if (!syncBeforeQuit || syncedBeforeQuit) return;
  event.preventDefault();
  finalSync().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (splash) return; // La fenêtre de démarrage se ferme avant l'ouverture de la principale.
  if (server) server.close();
  app.quit();
});
