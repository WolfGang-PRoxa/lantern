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
// 'git' : livres dans un dossier Git (copie synchronisée ou installation) ; 'drive' : dans un dossier choisi
// par l'utilisateur et synchronisé par Google Drive pour ordinateur (pas de Git pour les livres).
let kind = 'git';

/** Dossier où se trouvent les livres (books/<livre>/…) : copie synchronisée, dossier Google Drive ou installation. */
export const dataRoot = () => current;
export const inDrive = () => kind === 'drive';
export const synced = () => kind === 'git' && current !== ROOT;
export function setDataRoot(dir, as = 'git') {
  current = dir;
  kind = as;
}
// Copie Git des livres (synchronisée avec GitHub si elle existe, sinon l'installation).
export const gitDataDir = () => (existsSync(path.join(DATA_DIR, '.git')) ? DATA_DIR : ROOT);

// Numéro qui change à chaque fois que des données arrivent d'un autre PC : l'interface recharge alors les livres,
// et refuse une écriture faite sur des données plus anciennes.
let generation = 1;
export const dataGeneration = () => generation;
export function bumpGeneration() {
  generation++;
}
