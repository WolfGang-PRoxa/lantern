// Emplacements de Lantern sur le PC.
// - ROOT : le dossier de l'installation (le code, à la version de la dernière release). Aucune donnée de l'utilisateur
//   n'y est écrite : une désinstallation ou une réinstallation ne touche donc jamais aux livres.
// - Dossier des données (%LOCALAPPDATA%\Lantern\donnees par défaut, modifiable dans Paramètres) : copie Git des livres, qui suit
//   la branche de GitHub (synchronisation entre les PC). Voir datafolder.mjs.
// - LEGACY_DATA_DIR : ancien emplacement de cette copie (jusqu'à la version 0.7), dans le dossier de l'installation.
//   Il est déplacé vers le dossier des données au premier lancement d'une version plus récente.
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const LEGACY_DATA_DIR = path.join(ROOT, '.lantern-livres');
export const LEGACY_CONFLICTS_DIR = path.join(ROOT, '.lantern-conflits');
// Branche locale de la copie des livres (elle est envoyée sur la branche principale de GitHub).
export const DATA_BRANCH = 'lantern-livres';

// Copie Git des livres en service (dossier des données, ou ancien emplacement si le déplacement a échoué).
let gitCopy = null;
// Dossier où sont lus et écrits les livres (books/<livre>/…).
let current = ROOT;
// 'git' : livres dans un dossier Git (copie des livres, ou installation en dernier recours) ; 'drive' : dans un
// dossier choisi par l'utilisateur et synchronisé par Google Drive pour ordinateur (pas de Git pour les livres).
let kind = 'git';

/** Dossier où se trouvent les livres (books/<livre>/…) : copie Git, dossier Google Drive ou installation. */
export const dataRoot = () => current;
export const inDrive = () => kind === 'drive';
// Les livres sont dans une copie Git à part (et non dans le dossier de l'installation).
export const synced = () => kind === 'git' && current !== ROOT;
export function setDataRoot(dir, as = 'git') {
  current = dir;
  kind = as;
}

/** Copie Git des livres en service, ou null. */
export const dataDir = () => gitCopy;
export function setGitCopy(dir) {
  gitCopy = dir;
}
// Copie Git des livres si elle existe, sinon l'installation (dernier recours).
export const gitDataDir = () => (gitCopy && existsSync(path.join(gitCopy, '.git')) ? gitCopy : ROOT);
// Dossier où ranger les versions mises de côté lors d'un désaccord.
export const conflictsDir = () => (gitCopy ? path.join(gitCopy, 'conflits') : LEGACY_CONFLICTS_DIR);

// Numéro qui change à chaque fois que des données arrivent d'un autre PC : l'interface recharge alors les livres,
// et refuse une écriture faite sur des données plus anciennes.
let generation = 1;
export const dataGeneration = () => generation;
export function bumpGeneration() {
  generation++;
}
