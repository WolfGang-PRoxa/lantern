// Version navigateur, pour le développement (« npm start », « npm run serve ») : lance le serveur local.
// L'application installée a son propre serveur (src/desktop/main.cjs) et l'ouvre aussi dans le navigateur
// (icône de la zone de notification › « Ouvrir dans le navigateur »).
import { exec } from 'node:child_process';

const port = Number(process.env.LANTERN_PORT) || 4317;
const argv = process.argv.slice(2);

const { startServer } = await import('./index.mjs');

const hooks = { mode: 'browser' };

startServer(port, hooks)
  .then((started) => {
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
