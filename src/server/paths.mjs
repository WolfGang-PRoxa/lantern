// Emplacements de Lantern sur le PC.
// - ROOT : le dossier de l'installation (le code, à la version de la dernière release).
// - DATA_DIR : copie de travail des livres qui suit la branche de GitHub (synchronisation entre les PC).
//   Créée au premier lancement avec la synchronisation activée ; tant qu'elle n'existe pas, les livres
//   sont lus dans le dossier de l'installation, comme avant.
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const DATA_DIR = path.join(ROOT, '.lantern-livres');
// Branche locale de cette copie de travail (elle est envoyée sur la branche principale de GitHub).
export const DATA_BRANCH = 'lantern-livres';

let current = existsSync(path.join(DATA_DIR, '.git')) ? DATA_DIR : ROOT;

/** Dossier Git où se trouvent les livres (books/<livre>/…) : la copie synchronisée, ou l'installation. */
export const dataRoot = () => current;
export const synced = () => current !== ROOT;
export function setDataRoot(dir) {
  current = dir;
}

// Numéro qui change à chaque fois que des données arrivent d'un autre PC : l'interface recharge alors les livres,
// et refuse une écriture faite sur des données plus anciennes.
let generation = 1;
export const dataGeneration = () => generation;
export function bumpGeneration() {
  generation++;
}
