// Bouton « Buy Me a Coffee » (soutien au développeur), que seul le propriétaire des applications peut masquer.
//
// Mécanisme commun à toutes les applications de WolfGang-PRoxa, pour qu'il fonctionne de la même façon partout :
// - dossier commun à ces applications sur le PC : %APPDATA%\WolfGang-PRoxa (~/.config/wolfgang-proxa ailleurs) ;
// - choix « masquer le bouton » dans soutien.json de ce dossier ({ "masque": true }) : masqué dans une application,
//   le bouton l'est dans toutes celles qui lisent ce fichier ;
// - le choix ne compte, et le réglage n'apparaît dans Paramètres, que si le propriétaire est reconnu sur ce PC
//   (ownerCheck : compte GitHub du propriétaire connecté, voir isOwnerAccount) ; pour tout autre utilisateur le bouton
//   reste affiché, même si le fichier existe.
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

// Propriétaire : le compte GitHub WolfGang-PRoxa, reconnu par son identifiant numérique (il ne change pas si le login
// change), tel que le service de synchronisation l'a vérifié par OAuth. Jamais une valeur lue seulement sur le PC.
export const OWNER_GITHUB_ID = 194086681;

/**
 * Le compte renvoyé par le service (GET /v1/account) est-il celui du propriétaire ? Il faut une réponse du service
 * (online), et l'identité GitHub du propriétaire : dans la liste des identités du compte, ou, pour un service sans
 * identités, le numéro du compte GitHub lui-même. Pas de compte, hors ligne ou connexion Google seule : non.
 */
export function isOwnerAccount(info) {
  if (!info || !info.connected || info.online !== true) return false;
  if (Array.isArray(info.identites)) return info.identites.some((i) => i?.id === `github:${OWNER_GITHUB_ID}`);
  return info.compte?.id === OWNER_GITHUB_ID;
}

// Reconnaissance du propriétaire sur ce PC (branchée par le serveur, voir index.mjs). Par défaut : personne.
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
