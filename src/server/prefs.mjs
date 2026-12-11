// Préférences de l'interface, propres à ce PC : réglages du mode lecture, position de lecture,
// onglet ouvert, brouillons de chapitres… Fichier : affichage.json dans le dossier des paramètres
// (%APPDATA%\Lantern sous Windows). Elles ne vont jamais dans le dépôt.
import fs from 'node:fs/promises';
import path from 'node:path';
import { settingsDir } from './settings.mjs';
import journal from './journal.cjs';
import i18n from './i18n.cjs';

const file = () => path.join(settingsDir(), 'affichage.json');
const KEY = /^lantern\.[\w.-]{1,120}$/;
const MAX_VALUE = 2_000_000;

let cache = null;
let writing = Promise.resolve();

export async function readPrefs() {
  if (cache) return cache;
  try {
    const data = JSON.parse(await fs.readFile(file(), 'utf-8'));
    cache = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    cache = {};
  }
  return cache;
}

// { set: { clé: valeur }, remove: [clé] } : seules les clés « lantern.* » à valeur texte sont gardées.
export async function updatePrefs(body) {
  const prefs = await readPrefs();
  const set = body && typeof body.set === 'object' && body.set ? body.set : {};
  const remove = Array.isArray(body?.remove) ? body.remove : [];
  for (const [k, v] of Object.entries(set)) {
    if (KEY.test(k) && typeof v === 'string' && v.length <= MAX_VALUE) prefs[k] = v;
  }
  for (const k of remove) if (typeof k === 'string') delete prefs[k];
  // Écritures à la suite, via un fichier temporaire : le fichier n'est jamais à moitié écrit.
  writing = writing
    .then(async () => {
      await fs.mkdir(settingsDir(), { recursive: true });
      const tmp = `${file()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(prefs), 'utf-8');
      await fs.rename(tmp, file());
    })
    .catch((e) => journal.warn(i18n.t('log.prefsNotSaved'), e));
  await writing;
  return { ok: true };
}
