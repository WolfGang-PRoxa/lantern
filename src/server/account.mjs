// Compte de synchronisation de ce PC (service Cloudflare de Lantern, connexion avec un compte GitHub ou Google).
// Fichier : %APPDATA%\Lantern\compte.json. La clé du PC y est chiffrée par Windows (safeStorage d'Electron, fourni par
// l'application de bureau avec setProtector) ; la version navigateur, sans Electron, la garde telle quelle.
import fs from 'node:fs/promises';
import path from 'node:path';
import { settingsDir } from './settings.mjs';

const file = () => path.join(settingsDir(), 'compte.json');

// { protect(text) → base64, unprotect(base64) → text } ou null.
let protector = null;
export function setProtector(p) {
  protector = p && typeof p.protect === 'function' && typeof p.unprotect === 'function' ? p : null;
}

let cache;

/** { jeton, compte: { id, login, fournisseur?, nom? }, appareil: { id, nom }, service, depuis } ou null. */
export async function readAccount() {
  if (cache !== undefined) return cache;
  try {
    const data = JSON.parse(await fs.readFile(file(), 'utf-8'));
    let jeton = data.jeton;
    if (data.chiffre) {
      if (!protector) {
        cache = null;
        return null;
      }
      jeton = protector.unprotect(data.chiffre);
    }
    cache = typeof jeton === 'string' && jeton ? { ...data, jeton, chiffre: undefined } : null;
  } catch {
    cache = null;
  }
  return cache;
}

export async function saveAccount({ jeton, compte, appareil, service }) {
  const data = { compte, appareil, service, depuis: new Date().toISOString() };
  if (protector) data.chiffre = protector.protect(jeton);
  else data.jeton = jeton;
  await fs.mkdir(settingsDir(), { recursive: true });
  const tmp = `${file()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf-8', mode: 0o600 });
  await fs.rename(tmp, file());
  cache = { ...data, jeton, chiffre: undefined };
  return cache;
}

export async function forgetAccount() {
  cache = null;
  await fs.rm(file(), { force: true });
}

/** Vue sans la clé, pour l'interface. */
export const publicAccount = (a) => (a ? { compte: a.compte, appareil: a.appareil, depuis: a.depuis } : null);
