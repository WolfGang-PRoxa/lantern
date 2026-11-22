// Version navigateur : met Lantern à jour si le réglage est actif, puis lance le serveur local.
import { exec, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.LANTERN_PORT) || 4317;
const argv = process.argv.slice(2);
const script = fileURLToPath(import.meta.url);

// Relance ce même script (nouveau code chargé) dans la même fenêtre de commande.
function relaunch(extra = []) {
  const child = spawn(
    process.execPath,
    [script, ...argv.filter((a) => a !== '--open' && a !== '--skip-update'), '--skip-update', ...extra],
    { stdio: 'inherit' },
  );
  child.on('exit', (code) => process.exit(code ?? 0));
}

const { readSettings, recordUpdate } = await import('./settings.mjs');
const { updateLantern, prepare } = await import('./update.mjs');

if (!argv.includes('--skip-update') && (await readSettings()).autoUpdate) {
  const result = await updateLantern({ log: (m) => console.log(m), fetchTimeout: 20_000 });
  await recordUpdate(result).catch(() => {});
  if (result.status !== 'up-to-date') console.log(result.message);
  if (result.status === 'updated' && result.needs.server) {
    console.log('Relance avec la nouvelle version…');
    relaunch(argv.includes('--open') ? ['--open'] : []);
    await new Promise(() => {});
  }
} else {
  const done = await prepare({ log: (m) => console.log(m) });
  if (done.error) console.error(done.error);
}

const { startServer } = await import('./index.mjs');

let server;
const hooks = {
  mode: 'browser',
  restart: () => {
    console.log('Relance de Lantern…');
    server.close();
    server.closeAllConnections?.();
    relaunch();
  },
};

// Après une relance, l'ancien serveur peut mettre un instant à libérer le port.
async function listen(attempts = argv.includes('--skip-update') ? 20 : 1) {
  try {
    return await startServer(port, hooks);
  } catch (err) {
    if (err.code !== 'EADDRINUSE' || attempts <= 1) throw err;
    await new Promise((r) => setTimeout(r, 500));
    return listen(attempts - 1);
  }
}

listen()
  .then((started) => {
    server = started.server;
    const url = `http://localhost:${started.port}`;
    console.log(`Lantern est lancé : ${url}`);
    console.log('Fermer cette fenêtre (ou Ctrl+C) arrête Lantern.');
    if (argv.includes('--open')) {
      const cmd =
        process.platform === 'win32'
          ? `start "" "${url}"`
          : process.platform === 'darwin'
            ? `open ${url}`
            : `xdg-open ${url}`;
      exec(cmd, () => {});
    }
  })
  .catch((err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Le port ${port} est déjà utilisé : Lantern est peut-être déjà ouvert sur http://localhost:${port}`,
      );
    } else {
      console.error(err);
    }
    process.exit(1);
  });
