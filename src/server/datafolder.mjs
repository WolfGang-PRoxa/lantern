// Dossier des données de Lantern : là où vivent les livres de ce PC, hors du dossier de l'installation.
//
// Par défaut : %LOCALAPPDATA%\Lantern\donnees (~/.local/share/lantern/donnees ailleurs que sous Windows), modifiable
// dans Paramètres (chemin enregistré dans settings.json, clé dataFolder). Les réglages, eux, restent dans
// %APPDATA%\Lantern et l'installation dans %LOCALAPPDATA%\Programs\Lantern.
// Contenu :
//   <dossier>\books\<livre>\…     les livres (texte, bible, storyboard, images…)
//   <dossier>\conflits\…          versions mises de côté lors d'un désaccord entre deux PC
//   <dossier>\.lantern\…          marque du dossier (donnees.json), état de la synchronisation, références de relecture
// Les livres passent d'un PC à l'autre par le service de synchronisation de Lantern (sync.mjs).
// Désinstaller ou réinstaller Lantern ne fait rien perdre.
//
// Migrations au lancement :
// - 0.11 : un dossier des versions 0.8 à 0.10 (copie Git des livres) est repris tel quel (adoptDataFolder) ; son
//   dossier .git est supprimé après la première synchronisation complète (retireGitCopy).
// - 0.10 : si aucun dossier n'a été choisi dans Paramètres et que Documents\Lantern (dossier par défaut des versions
//   0.8 et 0.9) est la copie des livres de Lantern, elle est déplacée dans le nouveau dossier par défaut avec moveDir
//   (renommage, ou copie vérifiée puis suppression de l'original) : commits pas encore envoyés, fichiers pas encore
//   enregistrés et conflits compris. Un dossier choisi à la main n'est jamais déplacé.
// - 0.8 : si l'ancienne copie synchronisée existe (« .lantern-livres » dans le dossier de l'installation), elle est
//   recréée dans le dossier des données avec ses commits (y compris ceux pas encore envoyés) et ses fichiers pas encore
//   enregistrés, puis vérifiée (même liste de fichiers, mêmes tailles, même dernier commit) avant que l'ancienne soit
//   supprimée ; sinon, la copie est créée depuis le dépôt de l'installation et les livres modifiés sur ce PC y sont
//   reportés.
// En cas d'échec, rien n'est supprimé : Lantern continue avec l'ancien emplacement et l'indique.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import {
  ROOT,
  LEGACY_DATA_DIR,
  LEGACY_CONFLICTS_DIR,
  DATA_BRANCH,
  dataDir,
  setDataDir,
  setDataRoot,
  bumpGeneration,
} from './paths.mjs';
import { git, tryGit, exclusive, mainBranch } from './git.mjs';
import { seedReferencesFromGit } from './review.mjs';
import { readSettings, writeSettingsPatch } from './settings.mjs';
import journal from './journal.cjs';

const MINUTE = 60_000;
const CONFLICTS = 'conflits';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// ----- Emplacement -----

// Dossier Documents de l'utilisateur (il peut avoir été déplacé, vers OneDrive par exemple : Windows le sait).
async function documentsDir() {
  if (process.env.LANTERN_DOCUMENTS_DIR) return process.env.LANTERN_DOCUMENTS_DIR;
  if (process.platform === 'win32') {
    const out = await new Promise((resolve) =>
      execFile(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders', '/v', 'Personal'],
        { windowsHide: true, timeout: 15_000 },
        (err, stdout) => resolve(err ? '' : stdout),
      ),
    );
    const m = /Personal\s+REG_\w+\s+(.+)/.exec(out);
    if (m && path.isAbsolute(m[1].trim())) return m[1].trim();
  }
  return path.join(os.homedir(), 'Documents');
}

// Dossier local de l'utilisateur pour les données lourdes (%LOCALAPPDATA% sous Windows, ~/.local/share ailleurs).
function localDataDir() {
  if (process.platform === 'win32')
    return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Lantern');
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'lantern');
}

export const defaultDataFolder = async () => path.join(localDataDir(), 'donnees');

// Dossier par défaut des versions 0.8 et 0.9, déplacé vers le nouveau dossier par défaut au lancement de la 0.10.
export const oldDefaultDataFolder = async () => path.join(await documentsDir(), 'Lantern');

// Aucun dossier choisi à la main pour ce PC (ni dans Paramètres, ni pour les essais) : le dossier par défaut s'applique.
async function usesDefaultFolder() {
  if (process.env.LANTERN_DATA_DIR) return false;
  const settings = await readSettings().catch(() => ({}));
  return !(typeof settings.dataFolder === 'string' && path.isAbsolute(settings.dataFolder));
}

// Dossier des données choisi pour ce PC (LANTERN_DATA_DIR : pour les essais).
export async function configuredDataFolder() {
  if (process.env.LANTERN_DATA_DIR) return path.resolve(process.env.LANTERN_DATA_DIR);
  const settings = await readSettings().catch(() => ({}));
  return typeof settings.dataFolder === 'string' && path.isAbsolute(settings.dataFolder)
    ? path.resolve(settings.dataFolder)
    : defaultDataFolder();
}

const samePath = (a, b) => {
  const norm = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  return norm(a) === norm(b);
};
// `inner` est-il `outer` ou un dossier dedans ?
const within = (inner, outer) => {
  const rel = path.relative(outer, inner);
  return samePath(inner, outer) || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

// Marque du dossier des données (0.11) : .lantern/donnees.json. Les versions 0.8 à 0.10 le reconnaissaient à sa copie
// Git (réglage Git lantern.donnees) ; la 0.11 pose la marque en reprenant ce dossier (adoptDataFolder).
const MARKER = ['.lantern', 'donnees.json'];
const markerFile = (dir) => path.join(dir, ...MARKER);

async function readMarker(dir) {
  try {
    return JSON.parse(await fs.readFile(markerFile(dir), 'utf-8'));
  } catch {
    return null;
  }
}

async function writeMarker(dir, data) {
  await fs.mkdir(path.dirname(markerFile(dir)), { recursive: true });
  await fs.writeFile(markerFile(dir), JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

// État d'un dossier : absent, vide, dossier des données de Lantern, ou autre chose.
async function inspect(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return 'absent';
    throw err;
  }
  if (!entries.length) return 'empty';
  if (entries.includes('.lantern') && (await readMarker(dir))) return 'ours';
  if (
    entries.includes('.git') &&
    (await tryGit(['config', '--local', '--get', 'lantern.donnees'], { cwd: dir })) === 'true'
  )
    return 'ours';
  return 'other';
}

// Nouveau dossier des données, vide : les livres arrivent par la synchronisation, ou sont créés dans Lantern.
async function createEmpty(target) {
  await fs.mkdir(path.join(target, 'books'), { recursive: true });
  await writeMarker(target, { version: 1, cree: new Date().toISOString() });
}

/**
 * Reprise d'un dossier des données des versions 0.8 à 0.10 (copie Git des livres) : Git ne sert plus aux livres.
 * Les fichiers restent en place. Le texte de chaque livre au dernier commit devient la version de référence de la
 * relecture (repères des lignes modifiées dans Édition). Le dossier .git est gardé jusqu'à la première synchronisation
 * complète avec le service (retireGitCopy), puis supprimé.
 */
export async function adoptDataFolder(dir) {
  if (await readMarker(dir)) return;
  const git = existsSync(path.join(dir, '.git'));
  if (git) await seedReferencesFromGit(dir).catch(() => {});
  await writeMarker(dir, { version: 1, repris: new Date().toISOString(), git: git ? 'a-retirer' : 'aucun' });
}

/** Après la première synchronisation complète : supprime l'historique Git d'une ancienne copie des livres. */
export async function retireGitCopy(dir) {
  const marker = await readMarker(dir);
  if (marker?.git !== 'a-retirer') return;
  await fs.rm(path.join(dir, '.git'), { recursive: true, force: true, maxRetries: 3 });
  await writeMarker(dir, { ...marker, git: 'retiree', retiree: new Date().toISOString() });
}

// ----- Copie vérifiée -----

// Liste des fichiers d'un dossier (chemin relatif → taille ; les dossiers sont notés aussi).
async function listing(dir, skip = () => false) {
  const out = new Map();
  const walk = async (d, rel) => {
    let entries;
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT' && !rel) return;
      throw err;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (skip(r)) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        out.set(`${r}/`, 'dossier');
        await walk(full, r);
      } else if (e.isFile()) out.set(r, (await fs.stat(full)).size);
      else out.set(r, 'autre');
    }
  };
  await walk(dir, '');
  return out;
}

// Première différence entre deux listes, ou null si elles sont identiques.
function difference(a, b) {
  for (const [k, v] of a) {
    if (!b.has(k)) return `${k} manque dans la copie`;
    if (b.get(k) !== v) return `${k} n'a pas la même taille`;
  }
  for (const k of b.keys()) if (!a.has(k)) return `${k} est en trop dans la copie`;
  return null;
}

async function verifySame(from, to, skip) {
  const diff = difference(await listing(from, skip), await listing(to, skip));
  if (diff) throw new Error(`la copie ne correspond pas à l'original (${diff})`);
}

// Copie un dossier puis vérifie la copie (même liste de fichiers, mêmes tailles).
async function copyVerified(from, to, skip = () => false) {
  await fs.cp(from, to, {
    recursive: true,
    errorOnExist: true,
    force: false,
    preserveTimestamps: true,
    filter: (src) => {
      const rel = path.relative(from, src).split(path.sep).join('/');
      return !rel || !skip(rel);
    },
  });
  await verifySame(from, to, skip);
}

// Suppression (les fichiers de Git en lecture seule sous Windows sont gérés par Node ; plusieurs essais si un fichier est occupé).
const removeDir = (dir) => fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });

// Dossier de travail temporaire à côté de la destination : la copie n'apparaît à sa place qu'une fois complète.
const stagingFor = (target) => path.join(path.dirname(target), `.${path.basename(target)}-preparation-${Date.now()}`);

async function placeStaging(staging, target) {
  if ((await inspect(target)) === 'empty') await fs.rmdir(target);
  await fs.rename(staging, target);
}

/**
 * Déplace un dossier : renommage direct si possible, sinon copie, vérification, puis suppression de l'original.
 * Renvoie { leftover } : dossier d'origine qui n'a pas pu être supprimé (la copie, elle, est complète).
 */
async function moveDir(from, to) {
  if ((await inspect(to)) === 'empty') await fs.rmdir(to);
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
    return { leftover: null };
  } catch {
    // Autre disque, ou fichier occupé : copie puis vérification.
  }
  try {
    await copyVerified(from, to);
  } catch (err) {
    await removeDir(to).catch(() => {});
    throw err;
  }
  try {
    await removeDir(from);
    return { leftover: null };
  } catch {
    return { leftover: from };
  }
}

// ----- Création de la copie Git -----

// Réglages Git propres à l'installation à reprendre dans la copie : identité, connexion à GitHub, fins de ligne.
const CONFIG_KEYS = [
  'user.name',
  'user.email',
  'credential.helper',
  'credential.https://github.com.username',
  'core.autocrlf',
];

async function copyConfig(from, to) {
  for (const key of CONFIG_KEYS) {
    const values = (await tryGit(['config', '--local', '--get-all', key], { cwd: from }))
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean);
    for (const value of values) await git(['config', '--add', key, value], { cwd: to });
  }
}

// Nouvelle copie Git dans `staging` : références récupérées depuis le dépôt de l'installation (sans Internet),
// dossier de travail réduit aux livres.
async function initCopy(staging, refspecs) {
  await fs.mkdir(staging, { recursive: true });
  await git(['init', '--quiet'], { cwd: staging });
  await git(['symbolic-ref', 'HEAD', `refs/heads/${DATA_BRANCH}`], { cwd: staging });
  await git(
    [
      'fetch',
      '--quiet',
      '--no-tags',
      '--update-head-ok',
      '--update-shallow',
      ROOT,
      ...refspecs,
      '+refs/tags/v*:refs/tags/v*',
    ],
    { cwd: staging, timeout: 15 * MINUTE },
  );
  const url = await tryGit(['remote', 'get-url', 'origin'], { cwd: ROOT });
  if (url) await git(['remote', 'add', 'origin', url], { cwd: staging });
  await copyConfig(ROOT, staging);
  await git(['config', 'lantern.donnees', 'true'], { cwd: staging });
  await git(['config', 'core.sparseCheckout', 'true'], { cwd: staging });
  const info = path.join(staging, '.git', 'info');
  await fs.mkdir(info, { recursive: true });
  await fs.writeFile(path.join(info, 'sparse-checkout'), '/books/\n');
  await fs.appendFile(path.join(info, 'exclude'), `\n/${CONFLICTS}/\n`);
  await git(['reset', '--quiet', '--hard'], { cwd: staging, timeout: 10 * MINUTE });
}

// Les anciennes copies laissées par une mise en place interrompue (.lantern-livres-<date>) et l'ancien dossier des
// conflits sont rangés dans conflits/ de la nouvelle copie.
const leftoverDirs = async () =>
  (await fs.readdir(ROOT).catch(() => []))
    .filter((n) => /^\.lantern-livres-\d+$/.test(n))
    .map((n) => path.join(ROOT, n));

// Déplace l'ancienne copie synchronisée (.lantern-livres, dans le dossier de l'installation) vers `target`.
async function migrateLegacy(target) {
  const old = LEGACY_DATA_DIR;
  const sha = await git(['rev-parse', 'HEAD'], { cwd: old }).then((o) => o.trim());
  if (await tryGit(['ls-files', '--unmerged'], { cwd: old }))
    throw new Error("une fusion est en cours dans l'ancienne copie des livres");
  const branch = await mainBranch();
  const remote = `refs/remotes/origin/${branch}`;
  const hasRemote = !!(await tryGit(['rev-parse', '--verify', '--quiet', remote], { cwd: ROOT }));
  await git(['update-ref', 'refs/lantern/a-deplacer', sha], { cwd: ROOT });
  const staging = stagingFor(target);
  const leftovers = await leftoverDirs();
  try {
    await initCopy(staging, [
      `+refs/lantern/a-deplacer:refs/heads/${DATA_BRANCH}`,
      ...(hasRemote ? [`+${remote}:${remote}`] : []),
      '+refs/lantern/*:refs/lantern/*',
    ]);
    // Fichiers des livres tels qu'ils sont sur le disque (modifications pas encore enregistrées comprises).
    await removeDir(path.join(staging, 'books'));
    if (existsSync(path.join(old, 'books'))) await copyVerified(path.join(old, 'books'), path.join(staging, 'books'));
    await tryGit(['update-index', '-q', '--refresh'], { cwd: staging });
    const head = await tryGit(['rev-parse', 'HEAD'], { cwd: staging });
    if (head !== sha) throw new Error('le dernier commit de la copie ne correspond pas');
    if (existsSync(LEGACY_CONFLICTS_DIR)) await copyVerified(LEGACY_CONFLICTS_DIR, path.join(staging, CONFLICTS));
    for (const dir of leftovers)
      await copyVerified(
        dir,
        path.join(staging, CONFLICTS, `ancienne-copie-${path.basename(dir).slice(1)}`),
        (rel) => rel === '.git',
      );
    await git(['config', 'lantern.migre-depuis', sha], { cwd: staging });
    await placeStaging(staging, target);
  } catch (err) {
    await removeDir(staging).catch(() => {});
    throw err;
  }
  // Dernière vérification à la place définitive, avant de supprimer quoi que ce soit.
  try {
    await verifySame(path.join(old, 'books'), path.join(target, 'books'));
  } catch (err) {
    await removeDir(target).catch(() => {});
    throw err;
  }
  return removeLegacy(leftovers);
}

// Supprime l'ancien emplacement (déjà recopié et vérifié). Renvoie le dossier qui n'a pas pu être supprimé, ou null.
async function removeLegacy(leftovers = []) {
  let leftover = null;
  try {
    await removeDir(LEGACY_DATA_DIR);
  } catch {
    leftover = LEGACY_DATA_DIR;
  }
  await tryGit(['worktree', 'prune'], { cwd: ROOT });
  await tryGit(['update-ref', '-d', 'refs/lantern/a-deplacer'], { cwd: ROOT });
  for (const dir of [LEGACY_CONFLICTS_DIR, ...leftovers]) await removeDir(dir).catch(() => {});
  return leftover;
}

// L'ancienne copie existe encore à côté de la nouvelle (sa suppression avait échoué) : elle est supprimée si elle
// n'a pas changé depuis le déplacement.
async function dropStaleLegacy(target) {
  const moved = await tryGit(['config', '--get', 'lantern.migre-depuis'], { cwd: target });
  const head = await tryGit(['rev-parse', 'HEAD'], { cwd: LEGACY_DATA_DIR });
  if (!moved || moved !== head)
    return `L'ancien dossier des livres ${LEGACY_DATA_DIR} est toujours là : il n'est plus utilisé, mais il n'a pas été supprimé car il a changé après le déplacement.`;
  const leftover = await removeLegacy(await leftoverDirs());
  return leftover
    ? `L'ancien dossier des livres ${leftover} n'a pas pu être supprimé (fichier ouvert ?). Il n'est plus utilisé.`
    : null;
}

// ----- Migration depuis Documents (0.10) -----

/**
 * Déplace la copie des livres de Documents\Lantern vers `target` (nouveau dossier par défaut), seulement si aucun
 * dossier n'a été choisi à la main et que Documents\Lantern est bien la copie de Lantern. Renvoie :
 * - {} : rien à faire ;
 * - { notice } : déplacement fait (avec, si besoin, l'ancien dossier qui n'a pas pu être entièrement supprimé) ;
 * - { from, error } : déplacement impossible, rien n'a été supprimé et la copie de Documents reste utilisée.
 */
async function moveFromDocuments(target) {
  if (!(await usesDefaultFolder())) return {};
  const from = await oldDefaultDataFolder();
  if (samePath(from, target) || (await inspect(from).catch(() => 'absent')) !== 'ours') return {};
  try {
    const state = await inspect(target);
    if (state === 'ours') {
      return {
        notice: `L'ancien dossier des livres ${from} est toujours là, à côté de ${target} : il n'est plus utilisé, mais il n'a pas été supprimé. Le supprimer à la main une fois vérifié que rien n'y manque.`,
      };
    }
    if (state === 'other') throw new Error(`le dossier ${target} existe déjà et contient d'autres fichiers`);
    if (await tryGit(['ls-files', '--unmerged'], { cwd: from }))
      throw new Error('une fusion est en cours dans la copie des livres');
    const { leftover } = await moveDir(from, target);
    bumpGeneration();
    return {
      notice: `Les livres ont été déplacés de ${from} vers ${target} (le dossier Documents n'est plus utilisé).${leftover ? ` L'ancien dossier ${leftover} n'a pas pu être entièrement supprimé (fichier ouvert ?) : il n'est plus utilisé.` : ''}`,
    };
  } catch (err) {
    const reason = (err.stderr || err.message || '').trim().split('\n').filter(Boolean).pop() || 'erreur inconnue';
    return {
      from,
      error: `Les livres n'ont pas pu être déplacés de ${from} vers ${target} : ${reason}. Rien n'a été supprimé : ils restent pour l'instant dans ${from}. Un autre dossier peut être choisi ci-dessous.`,
    };
  }
}

// ----- État, mise en place au lancement, changement de dossier -----

const location = { folder: null, defaultFolder: null, error: null, notice: null, conflicts: [] };
export const locationView = () => ({ ...location, active: dataDir() });

// Les écritures des livres attendent la fin d'un déplacement du dossier des données.
let moving = null;
export const dataIdle = () => moving || Promise.resolve();

/**
 * Au lancement : trouve (ou crée, ou déplace depuis l'ancien emplacement) la copie des livres dans le dossier des
 * données. Ne lève pas d'erreur : en cas d'échec, l'ancien emplacement reste utilisé et l'erreur est dans locationView().
 */
export function prepareDataLocation() {
  return exclusive(async () => {
    const target = await configuredDataFolder();
    Object.assign(location, { folder: target, defaultFolder: await defaultDataFolder(), error: null, notice: null });
    const legacy = existsSync(path.join(LEGACY_DATA_DIR, '.git'));
    // Copie des livres restée dans Documents\Lantern (versions 0.8 et 0.9) : déplacée vers le nouveau dossier par défaut.
    const fromDocuments = await moveFromDocuments(target);
    if (fromDocuments.error) {
      setDataDir(fromDocuments.from);
      location.error = fromDocuments.error;
      journal.error('Dossier des données :', fromDocuments.error);
      setDataRoot(fromDocuments.from);
      return locationView();
    }
    if (fromDocuments.notice) location.notice = fromDocuments.notice;
    try {
      const state = await inspect(target);
      if (state === 'ours') {
        setDataDir(target);
        if (legacy) location.notice = (await dropStaleLegacy(target).catch(() => null)) || location.notice;
      } else if (state === 'other') {
        throw new Error(
          `le dossier ${target} existe déjà et contient d'autres fichiers. Choisir un autre dossier pour les livres dans Paramètres`,
        );
      } else if (legacy) {
        const leftover = await migrateLegacy(target);
        setDataDir(target);
        location.notice = `Les livres ont été déplacés dans ${target}, hors du dossier d'installation de Lantern.${leftover ? ` L'ancien dossier ${leftover} n'a pas pu être supprimé (fichier ouvert ?) ; il n'est plus utilisé.` : ''}`;
      } else {
        await createEmpty(target);
        setDataDir(target);
      }
      await adoptDataFolder(target);
    } catch (err) {
      const reason = (err.stderr || err.message || '').trim().split('\n').filter(Boolean).pop() || 'erreur inconnue';
      setDataDir(legacy ? LEGACY_DATA_DIR : null);
      location.error = `Les livres n'ont pas pu être placés dans ${target} : ${reason}. Rien n'a été supprimé : ils restent pour l'instant dans le dossier de l'installation (${legacy ? LEGACY_DATA_DIR : path.join(ROOT, 'books')}).`;
      journal.error(`Dossier des données ${target} :`, err);
    }
    setDataRoot(dataDir() || ROOT);
    return locationView();
  });
}

// Vérifie le dossier choisi dans Paramètres pour les données.
async function checkNewFolder(folder) {
  if (typeof folder !== 'string' || !folder.trim()) throw httpError(400, 'Choisis un dossier.');
  if (!path.isAbsolute(folder.trim()))
    throw httpError(400, 'Indique le chemin complet du dossier (par exemple D:\\Lantern).');
  const dir = path.resolve(folder.trim());
  if (within(dir, ROOT))
    throw httpError(
      400,
      "Ce dossier est dans celui de l'installation de Lantern, que la désinstallation efface : choisis-en un autre.",
    );
  const settings = await readSettings().catch(() => ({}));
  if (settings.driveFolder && (within(dir, settings.driveFolder) || within(settings.driveFolder, dir)))
    throw httpError(400, 'Ce dossier est mêlé à l’ancien dossier Google Drive des livres : choisis-en un autre.');
  const current = dataDir();
  if (current && current !== LEGACY_DATA_DIR) {
    if (samePath(dir, current)) throw httpError(400, 'Les livres sont déjà dans ce dossier.');
    if (within(dir, current))
      throw httpError(400, 'Ce dossier est à l’intérieur du dossier actuel des livres : choisis-en un autre.');
  }
  const state = await inspect(dir).catch((err) => {
    throw httpError(400, `Dossier inaccessible : ${err.code || err.message}.`);
  });
  if (state === 'ours')
    throw httpError(
      400,
      `Le dossier ${dir} contient déjà une copie des livres de Lantern : choisis un dossier vide ou qui n'existe pas encore.`,
    );
  if (state === 'other')
    throw httpError(
      400,
      `Le dossier ${dir} n'est pas vide : choisis un dossier vide ou qui n'existe pas encore (Lantern le crée).`,
    );
  try {
    await fs.mkdir(path.dirname(dir), { recursive: true });
    const probe = path.join(path.dirname(dir), `.lantern-test-${process.pid}`);
    await fs.writeFile(probe, 'ok');
    await fs.rm(probe, { force: true });
  } catch (err) {
    throw httpError(400, `Lantern ne peut pas écrire dans ${path.dirname(dir)} : ${err.code || err.message}.`);
  }
  return dir;
}

/**
 * Change le dossier des données (Paramètres) : la copie des livres y est déplacée (renommée, ou copiée, vérifiée puis
 * supprimée de l'ancien dossier). `folder` vide ou null : revenir au dossier par défaut (%LOCALAPPDATA%\Lantern\donnees).
 */
export async function changeDataFolder(folder, { waitFor = () => Promise.resolve() } = {}) {
  const fallback = await defaultDataFolder();
  const dir = await checkNewFolder(folder && String(folder).trim() ? folder : fallback);
  let release;
  moving = new Promise((r) => (release = r));
  try {
    await waitFor();
    return await exclusive(async () => {
      const from = dataDir();
      const save = () => writeSettingsPatch({ dataFolder: samePath(dir, fallback) ? null : dir });
      // Pas encore de copie au bon endroit (déplacement du premier lancement en échec) : nouvel essai vers ce dossier.
      if (!from || from === LEGACY_DATA_DIR) {
        await save();
        return { retry: true };
      }
      const { leftover } = await moveDir(from, dir);
      setDataDir(dir);
      setDataRoot(dir);
      bumpGeneration();
      await save();
      Object.assign(location, {
        folder: dir,
        error: null,
        notice: leftover
          ? `Les livres sont maintenant dans ${dir}. L'ancien dossier ${leftover} n'a pas pu être entièrement supprimé (fichier ouvert ?) : il n'est plus utilisé.`
          : `Les livres sont maintenant dans ${dir}.`,
      });
      return { retry: false };
    }).then(async ({ retry }) => {
      if (retry) {
        await prepareDataLocation();
        if (location.error) throw httpError(409, location.error);
      }
      return locationView();
    });
  } finally {
    moving = null;
    release();
  }
}

/** Ouvre le dossier des données en service dans l'explorateur de fichiers (Paramètres › « Ouvrir le dossier »). */
export async function openDataFolder({ opener } = {}) {
  const dir = dataDir() || location.folder;
  if (!dir || !existsSync(dir)) throw httpError(404, "Le dossier des livres n'existe pas encore.");
  if (typeof opener === 'function') await opener(dir);
  else await openWithSystem(dir);
  return { folder: dir };
}

/** Ouvre un dossier dans l'Explorateur (ou un fichier avec son programme habituel), sans Electron. */
export function openWithSystem(target) {
  const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  return new Promise((resolve, reject) => {
    const child = spawn(command, [target], { detached: true, stdio: 'ignore', windowsHide: false });
    child.once('error', (err) =>
      reject(
        httpError(
          500,
          `${target} n'a pas pu être ouvert (${err.code || err.message}) : ouvre-le depuis l'Explorateur.`,
        ),
      ),
    );
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}
