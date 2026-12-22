// Raccourcis Windows vers Lantern (Paramètres › Fenêtre) : Bureau et menu Démarrer. Même nom que ceux de l'installeur,
// pour que la désinstallation les retire aussi.

const fs = require('node:fs');
const path = require('node:path');

/** Fichier du raccourci. `folder(name)` : app.getPath d'Electron. */
function shortcutFile(place, folder) {
  if (place === 'desktop') return path.join(folder('desktop'), 'Lantern.lnk');
  return path.join(folder('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Lantern.lnk');
}

/** Un raccourci « Lantern » déjà présent ouvre-t-il un autre programme, à ne pas écraser ? */
function opensAnotherProgram(file, target, read) {
  if (!fs.existsSync(file)) return false;
  let current;
  try {
    current = read(file).target;
  } catch {
    return true; // Pas un raccourci lisible.
  }
  const name = (value) => path.win32.basename(value).toLowerCase();
  return name(current) !== name(target) && fs.existsSync(current);
}

/**
 * Crée le raccourci, ou répare celui de Lantern. Renvoie 'created', 'taken' (le nom est pris par un autre programme) ou
 * 'failed'. `shell` : celui d'Electron.
 */
function createShortcut(place, { folder, shell, target }) {
  const file = shortcutFile(place, folder);
  if (opensAnotherProgram(file, target, (f) => shell.readShortcutLink(f))) return 'taken';
  // Même identifiant que la fenêtre (setAppUserModelId) : Windows les regroupe dans la barre des tâches.
  const options = { target, cwd: path.dirname(target), icon: target, iconIndex: 0, appUserModelId: 'Lantern' };
  return shell.writeShortcutLink(file, 'create', options) ? 'created' : 'failed';
}

module.exports = { shortcutFile, createShortcut };
