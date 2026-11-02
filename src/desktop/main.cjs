// Version application de bureau : une fenêtre Electron qui affiche la même interface que le navigateur.
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let server;

async function createWindow() {
  const { startServer } = await import(pathToFileURL(path.join(__dirname, '../server/index.mjs')).href);
  // Port 0 : le système choisit un port libre, pour ne pas gêner une version navigateur déjà ouverte.
  const started = await startServer(0);
  server = started.server;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#0b1116',
    title: 'Lantern',
    autoHideMenuBar: true,
  });
  // Les liens externes s'ouvrent dans le navigateur habituel.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  await win.loadURL(`http://127.0.0.1:${started.port}`);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (server) server.close();
  app.quit();
});
