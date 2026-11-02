import { exec } from 'node:child_process';
import { startServer } from './index.mjs';

const port = Number(process.env.LANTERN_PORT) || 4317;

startServer(port)
  .then(({ port }) => {
    const url = `http://localhost:${port}`;
    console.log(`Lantern est lancé : ${url}`);
    console.log('Ferme cette fenêtre (ou Ctrl+C) pour arrêter Lantern.');
    if (process.argv.includes('--open')) {
      const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`;
      exec(cmd, () => {});
    }
  })
  .catch((err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Le port ${port} est déjà utilisé : Lantern est peut-être déjà ouvert sur http://localhost:${port}`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
