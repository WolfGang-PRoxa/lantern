// Emplacements de Lantern sur le PC.
// - ROOT : le dossier de l'installation (le code, à la version de la dernière release). Aucune donnée de l'utilisateur
//   n'y est écrite : une désinstallation ou une réinstallation ne touche donc jamais aux livres.
// - Dossier des données (%LOCALAPPDATA%\Lantern\donnees par défaut, modifiable dans Paramètres) : les livres de ce PC,
//   synchronisés par le service de Lantern (voir datafolder.mjs et sync.mjs). Jusqu'à la version 0.10, c'était une copie
//   Git des livres ; la 0.11 la reprend telle quelle.
// - LEGACY_DATA_DIR : ancien emplacement de cette copie (jusqu'à la version 0.7), dans le dossier de l'installation.
//   Il est déplacé vers le dossier des données au premier lancement d'une version plus récente.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const LEGACY_DATA_DIR = path.join(ROOT, '.lantern-livres');
export const LEGACY_CONFLICTS_DIR = path.join(ROOT, '.lantern-conflits');
// Branche locale de la copie des livres (elle est envoyée sur la branche principale de GitHub).
export const DATA_BRANCH = 'lantern-livres';

// Dossier des données en service (ou ancien emplacement si le déplacement a échoué).
let dataFolder = null;
// Dossier où sont lus et écrits les livres (books/<livre>/…).
let current = ROOT;
// 'data' : livres dans le dossier des données (ou l'installation en dernier recours) ; 'drive' : dans un dossier choisi
// par l'utilisateur et synchronisé par Google Drive pour ordinateur.
let kind = 'data';

/** Dossier où se trouvent les livres (books/<livre>/…) : dossier des données, dossier Google Drive ou installation. */
export const dataRoot = () => current;
export const inDrive = () => kind === 'drive';
export function setDataRoot(dir, as = 'data') {
  current = dir;
  kind = as;
}

/** Dossier des données en service, ou null. */
export const dataDir = () => dataFolder;
export function setDataDir(dir) {
  dataFolder = dir;
}
// Dossier où ranger les versions mises de côté lors d'un désaccord.
export const conflictsDir = () => (dataFolder ? path.join(dataFolder, 'conflits') : LEGACY_CONFLICTS_DIR);

// Numéro qui change à chaque fois que des données arrivent d'un autre PC : l'interface recharge alors les livres,
// et refuse une écriture faite sur des données plus anciennes.
let generation = 1;
export const dataGeneration = () => generation;
export function bumpGeneration() {
  generation++;
}
