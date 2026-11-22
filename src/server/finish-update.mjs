// Termine l'installation de Lantern en dehors de l'application :
//   node src/server/finish-update.mjs [--wait <pid>] [--launch]
// --wait <pid> : attend la fermeture de la fenêtre Lantern (Electron ne peut pas remplacer ses propres fichiers).
// --launch     : relance l'application de bureau à la fin.
// --background : la relance se fait en arrière-plan (Lantern démarré avec Windows, fenêtre pas encore ouverte).
// Utilisé par l'installeur et quand une mise à jour change les composants d'Electron.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './library.mjs';
import { prepare } from './update.mjs';
import { settingsDir } from './settings.mjs';

const args = process.argv.slice(2);
const waitIndex = args.indexOf('--wait');
const pid = waitIndex >= 0 ? Number(args[waitIndex + 1]) : 0;
const launch = args.includes('--launch');
const background = args.includes('--background');

fs.mkdirSync(settingsDir(), { recursive: true });
const logFile = path.join(settingsDir(), 'update.log');
const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(msg);
  fs.appendFileSync(logFile, line + '\n');
};

function alive(p) {
  try {
    process.kill(p, 0);
    return true;
  } catch {
    return false;
  }
}

if (pid) {
  log(`Attente de la fermeture de Lantern (${pid})…`);
  for (let i = 0; i < 120 && alive(pid); i++) await new Promise((r) => setTimeout(r, 500));
  await new Promise((r) => setTimeout(r, 1000));
}

const done = await prepare({ root: ROOT, log, canInstallDeps: true });
if (done.error) {
  log(done.error);
  process.exitCode = 1;
} else {
  log('Installation à jour.');
}

if (launch && !done.error) {
  const electron = createRequire(path.join(ROOT, 'package.json'))('electron');
  spawn(electron, [ROOT, '--skip-update', ...(background ? ['--autostart'] : [])], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  }).unref();
}
