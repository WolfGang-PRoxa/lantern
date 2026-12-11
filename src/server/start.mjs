// Version navigateur, pour le développement (« npm start », « npm run serve ») : lance le serveur local.
// L'application installée a son propre serveur (src/desktop/main.cjs) et l'ouvre aussi dans le navigateur
// (icône de la zone de notification › « Ouvrir dans le navigateur »).
import { exec } from 'node:child_process';
import i18n from './i18n.cjs';

const { t } = i18n;

const port = Number(process.env.LANTERN_PORT) || 4317;
const argv = process.argv.slice(2);

const { startServer } = await import('./index.mjs');

const hooks = { mode: 'browser' };

startServer(port, hooks)
  .then((started) => {
    const url = `http://localhost:${started.port}`;
    console.log(t('start.running', { url }));
    console.log(t('start.stop'));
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
      console.error(t('start.portInUse', { port }));
    } else {
      console.error(err);
    }
    process.exit(1);
  });
