// Bouton « Buy Me a Coffee » (soutien au développeur), que seul le propriétaire des applications peut masquer.
//
// Mécanisme commun à toutes les applications de WolfGang-PRoxa, pour qu'il fonctionne de la même façon partout :
// - dossier commun à ces applications sur le PC : %APPDATA%\WolfGang-PRoxa (~/.config/wolfgang-proxa ailleurs) ;
// - choix « masquer le bouton » dans soutien.json de ce dossier ({ "masque": true }) : masqué dans une application,
//   le bouton l'est dans toutes celles qui lisent ce fichier ;
// - le choix ne compte, et le réglage n'apparaît dans Paramètres, que si le propriétaire est reconnu sur ce PC
//   (ownerCheck) ; pour tout autre utilisateur le bouton reste affiché, même si le fichier existe.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const SUPPORT_URL = 'https://buymeacoffee.com/wolfgang_proxa';

export function publisherDir() {
  if (process.env.WOLFGANG_PROXA_DIR) return process.env.WOLFGANG_PROXA_DIR;
  if (process.platform === 'win32')
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'WolfGang-PRoxa');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'wolfgang-proxa');
}

const prefFile = () => path.join(publisherDir(), 'soutien.json');

async function readPref() {
  try {
    return JSON.parse(await fs.readFile(prefFile(), 'utf-8'));
  } catch {
    return {};
  }
}

// Reconnaissance du propriétaire sur ce PC (à brancher : voir la décision de Romain). Par défaut : personne.
let ownerCheck = async () => false;
export function setOwnerCheck(fn) {
  ownerCheck = typeof fn === 'function' ? fn : async () => false;
}
const isOwner = () => Promise.resolve(ownerCheck()).catch(() => false);

/** { url, hidden, canHide } pour l'interface. */
export async function supportView() {
  const owner = await isOwner();
  const pref = owner ? await readPref() : {};
  return { url: SUPPORT_URL, hidden: owner && pref.masque === true, canHide: owner };
}

/** Masque ou réaffiche le bouton (propriétaire seulement), pour toutes les applications de ce PC. */
export async function setSupportHidden(hidden) {
  if (!(await isOwner()))
    throw Object.assign(new Error('Seul le propriétaire de Lantern peut masquer ce bouton.'), { status: 403 });
  const pref = await readPref();
  await fs.mkdir(publisherDir(), { recursive: true });
  const tmp = `${prefFile()}.tmp`;
  await fs.writeFile(
    tmp,
    JSON.stringify({ ...pref, masque: Boolean(hidden), modifie: new Date().toISOString() }, null, 2) + '\n',
  );
  await fs.rename(tmp, prefFile());
  return supportView();
}
