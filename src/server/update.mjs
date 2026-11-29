// Mise à jour de Lantern depuis GitHub : passe à la dernière version publiée (release, tag « vX.Y.Z »),
// réinstalle les dépendances si elles ont changé, puis reconstruit l'interface.
// Les commits poussés sur main sans release ne sont jamais installés.
// Les données des livres modifiées sur le PC (texte, bible, storyboard…) sont conservées.
import { execFile, exec } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from './library.mjs';
import { exclusive } from './git.mjs';

const MINUTE = 60_000;

// Fichiers dont le changement demande une action après la mise à jour.
const DEPS = /^package(-lock)?\.json$/;
const CLIENT = /^(src\/client\/|public\/|index\.html$|vite\.config|tsconfig|package(-lock)?\.json$)/;
const SERVER = /^(src\/server\/|package(-lock)?\.json$)/;
const DESKTOP = /^(src\/desktop\/|package(-lock)?\.json$)/;

function run(file, args, { cwd, timeout = MINUTE, env = {}, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { cwd, timeout, windowsHide: true, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, ...env } },
      (error, stdout, stderr) => {
        if (error) return reject(Object.assign(error, { stdout, stderr }));
        resolve(stdout);
      },
    );
    if (input) child.stdin?.write(input);
    child.stdin?.end();
  });
}

// Git sans aucune question interactive : sans accès, la commande échoue au lieu d'attendre une réponse.
export const GIT_ENV = {
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_MERGE_AUTOEDIT: 'no',
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  LC_ALL: 'C',
};

export function gitIn(root, args, opts = {}) {
  return run('git', args, { cwd: root, ...opts, env: { ...GIT_ENV, ...(opts.env || {}) } });
}

const lines = (out) =>
  out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export function explainNetworkError(err) {
  const text = `${err.stderr || ''}\n${err.message || ''}`;
  if (err.killed || err.signal === 'SIGTERM')
    return { reason: 'offline', message: 'GitHub ne répond pas (connexion Internet ?).' };
  if (
    /Could not resolve host|CONNECT tunnel failed|Failed to connect|Connection timed out|Connection refused|unable to access/i.test(
      text,
    ) &&
    !/returned error: 40[13]/.test(text)
  )
    return { reason: 'offline', message: 'Impossible de joindre GitHub : pas de connexion Internet ?' };
  if (
    /could not read Username|Authentication failed|terminal prompts disabled|returned error: 40[13]|Repository not found|Permission denied|denied to|Cannot prompt/i.test(
      text,
    )
  )
    return { reason: 'auth', message: "GitHub refuse l'accès au dépôt : se connecter à GitHub dans Paramètres." };
  const last = lines(err.stderr || err.message || '').pop();
  return { reason: 'error', message: last || 'Erreur Git inconnue.' };
}

// Exécutable Node pour lancer Vite : dans l'application de bureau, Electron sait aussi se comporter comme Node.
function nodeCommand() {
  return process.versions.electron
    ? { file: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }
    : { file: process.execPath, env: {} };
}

export async function buildClient(root = ROOT, log = () => {}) {
  log("Construction de l'interface…");
  const { file, env } = nodeCommand();
  await run(file, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'], {
    cwd: root,
    env,
    timeout: 5 * MINUTE,
  });
}

export function installDependencies(root = ROOT, log = () => {}) {
  log('Installation des composants (une à deux minutes)…');
  return new Promise((resolve, reject) => {
    // --ignore-scripts : aucun script d'installation des paquets ne s'exécute (Electron est installé à part, avec
    // vérification de son empreinte). « npm ci » n'est pas possible ici : il effacerait Electron pendant qu'il tourne.
    exec(
      'npm install --ignore-scripts --no-audit --no-fund',
      { cwd: root, timeout: 10 * MINUTE, windowsHide: true, maxBuffer: 20 * 1024 * 1024 },
      (error, stdout, stderr) => (error ? reject(Object.assign(error, { stdout, stderr })) : resolve(stdout)),
    );
  });
}

// Electron ne peut pas remplacer ses propres fichiers pendant qu'il tourne : si sa version change,
// l'installation des composants se fait après la fermeture de la fenêtre.
export function electronOutdated(root = ROOT) {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf-8'));
    const wanted = lock.packages?.['node_modules/electron']?.version;
    const installed = createRequire(path.join(root, 'package.json'))('electron/package.json').version;
    return Boolean(wanted && installed !== wanted);
  } catch {
    return true;
  }
}

// Dernière version publiée parmi les tags locaux « vX.Y.Z » (récupérés depuis GitHub juste avant).
// Seul un tag posé sur la branche principale compte : un tag isolé (poussé sur un commit qui n'est pas dans main)
// n'est jamais installé, même avec un numéro plus élevé.
export async function latestRelease(root = ROOT, mainRef = null) {
  const tags = lines(await gitIn(root, ['tag', '--list', 'v*', '--sort=-v:refname']).catch(() => '')).filter((t) =>
    /^v\d+\.\d+\.\d+$/.test(t),
  );
  if (!mainRef) return tags[0] || null;
  for (const tag of tags) {
    const onMain = await gitIn(root, ['merge-base', '--is-ancestor', `refs/tags/${tag}^{commit}`, mainRef]).then(
      () => true,
      () => false,
    );
    if (onMain) return tag;
  }
  return null;
}

function inProgress(root) {
  const gitDir = path.join(root, '.git');
  return ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD'].some((f) =>
    fs.existsSync(path.join(gitDir, f)),
  );
}

// Version installée : commit courant et sa date.
export async function currentVersion(root = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
  let commit = null;
  let date = null;
  let branch = null;
  let release = null;
  try {
    [commit, date] = (await gitIn(root, ['log', '-1', '--format=%h%x09%cI'])).trim().split('\t');
    branch = (await gitIn(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])).trim() || null;
    release =
      (await gitIn(root, ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*']).catch(() => '')).trim() || null;
  } catch {
    // Pas un dépôt Git (copie téléchargée en ZIP) : seule la version du paquet est connue.
  }
  return { app: pkg.version, commit, date, branch, release };
}

const DEPS_STAMP = ['node_modules', '.lantern-deps'];
const BUILD_STAMP = ['dist', '.lantern-build'];

const readStamp = (root, parts) => {
  try {
    return fs.readFileSync(path.join(root, ...parts), 'utf-8').trim() || null;
  } catch {
    return null;
  }
};
const writeStamp = (root, parts, commit) => {
  if (!commit) return;
  try {
    fs.writeFileSync(path.join(root, ...parts), commit + '\n');
  } catch {
    // Sans marque, la prochaine vérification refera simplement le travail.
  }
};

const head = (root) =>
  gitIn(root, ['rev-parse', 'HEAD']).then(
    (o) => o.trim(),
    () => null,
  );

// Le code a-t-il changé (selon `pattern`) depuis le commit marqué ? Sans marque : on suppose que non.
async function changedSince(root, stamp, current, pattern) {
  if (!stamp || !current || stamp === current) return false;
  try {
    return lines(await gitIn(root, ['diff', '--name-only', stamp, current])).some((f) => pattern.test(f));
  } catch {
    return true; // Commit inconnu : mieux vaut refaire.
  }
}

/**
 * Remet l'installation en ordre après un changement du code (mise à jour, git pull, commit et push) :
 * réinstalle les composants si package.json a changé, reconstruit l'interface si son code a changé.
 * Les marques dans node_modules/ et dist/ retiennent le commit pour lequel chaque étape a été faite.
 */
// Le programme Electron (electron.exe) est téléchargé par un script d'installation du paquet « electron ».
// Certaines versions de npm n'exécutent plus ces scripts d'office : Lantern vérifie et le lance lui-même.
export function electronInstalled(root = ROOT) {
  try {
    const dir = path.join(root, 'node_modules', 'electron');
    const exe = fs.readFileSync(path.join(dir, 'path.txt'), 'utf-8').trim();
    return Boolean(exe) && fs.existsSync(path.join(dir, 'dist', exe));
  } catch {
    return false;
  }
}

const ELECTRON_EXE =
  { win32: 'electron.exe', darwin: 'Electron.app/Contents/MacOS/Electron' }[process.platform] || 'electron';

// Décompresse une archive zip avec les outils du système (tar.exe est fourni avec Windows 10 et 11).
async function unzip(zip, dest) {
  if (process.platform === 'win32') {
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    try {
      await run(tar, ['-xf', zip, '-C', dest], { timeout: 10 * MINUTE });
      return;
    } catch {
      const ps = `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`;
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 10 * MINUTE });
      return;
    }
  }
  await run('unzip', ['-q', '-o', zip, '-d', dest], { timeout: 10 * MINUTE });
}

// Télécharge Electron (ou le reprend du cache) puis le décompresse dans node_modules/electron/dist.
// Le script d'installation du paquet « electron » s'arrête parfois après le premier fichier de l'archive
// avec les versions récentes de Node, sans signaler d'erreur : Lantern fait donc la décompression lui-même.
async function installElectron(root, log) {
  if (electronInstalled(root)) return;
  log("Téléchargement de l'application de bureau (Electron)…");
  const dir = path.join(root, 'node_modules', 'electron');
  const req = createRequire(path.join(dir, 'package.json'));
  const { version } = req('./package.json');
  // @electron/get est un module ES depuis sa version 5 (Electron 45) : chargé par import(), qui accepte aussi l'ancien format.
  const getModule = await import(pathToFileURL(req.resolve('@electron/get')).href);
  const downloadArtifact = getModule.downloadArtifact || getModule.default?.downloadArtifact;
  const zip = await downloadArtifact({
    version,
    artifactName: 'electron',
    platform: process.platform,
    arch: process.arch,
    checksums: req('./checksums.json'),
  });
  log("Installation de l'application de bureau (Electron)…");
  const dist = path.join(dir, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  await unzip(zip, dist);
  const types = path.join(dist, 'electron.d.ts');
  if (fs.existsSync(types)) fs.renameSync(types, path.join(dir, 'electron.d.ts'));
  fs.writeFileSync(path.join(dir, 'path.txt'), ELECTRON_EXE);
  if (!electronInstalled(root)) throw new Error(`${ELECTRON_EXE} est absent de l'archive décompressée (${zip}).`);
}

// canInstallDeps : par défaut, l'installation des composants est possible sauf dans l'application de bureau quand
// la version d'Electron demandée a changé (elle se fait alors après la fermeture, par finish-update.mjs).
// Calculé après la mise à jour du code, puisque c'est le package-lock.json reçu qui donne la nouvelle version.
const canInstallNow = (root) => !process.versions.electron || !electronOutdated(root);

export async function prepare({
  root = ROOT,
  log = () => {},
  canInstallDeps = canInstallNow(root),
  changed = [],
} = {}) {
  const current = await head(root);
  const deps =
    !fs.existsSync(path.join(root, 'node_modules', 'vite')) ||
    (!process.versions.electron && !electronInstalled(root)) ||
    changed.some((f) => DEPS.test(f)) ||
    (await changedSince(root, readStamp(root, DEPS_STAMP), current, DEPS));
  const build =
    !fs.existsSync(path.join(root, 'dist', 'index.html')) ||
    deps ||
    changed.some((f) => CLIENT.test(f)) ||
    (await changedSince(root, readStamp(root, BUILD_STAMP), current, CLIENT));
  const done = { deps, build, depsPending: false, error: null };
  if (deps) {
    if (!canInstallDeps) return { ...done, depsPending: true };
    try {
      await installDependencies(root, log);
    } catch (err) {
      return {
        ...done,
        error: `Les composants de Lantern n'ont pas pu être installés : ${lines(err.stderr || err.message || '').pop() || 'erreur npm'}`,
      };
    }
    try {
      await installElectron(root, log);
    } catch (err) {
      return {
        ...done,
        error: `L'application de bureau (Electron) n'a pas pu être téléchargée : ${lines(err.stderr || err.message || '').pop() || 'erreur inconnue'}. La version navigateur (« Lantern (navigateur) ») reste utilisable.`,
      };
    }
    writeStamp(root, DEPS_STAMP, current);
  }
  if (build) {
    try {
      await buildClient(root, log);
      writeStamp(root, BUILD_STAMP, current);
    } catch (err) {
      return {
        ...done,
        error: `L'interface n'a pas pu être reconstruite : ${lines(err.stderr || err.message || '').pop() || 'erreur Vite'}`,
      };
    }
  }
  return done;
}

/**
 * Cherche et applique une mise à jour, puis remet l'installation en ordre (voir prepare).
 * Renvoie { status, message, commits, files, needs: { server, desktop }, depsPending }.
 * status : 'updated' | 'up-to-date' | 'offline' | 'auth' | 'skipped' | 'error'.
 * Ne lève pas d'erreur : un échec est décrit dans le résultat, et Lantern démarre quand même.
 */
export function updateLantern({ root = ROOT, log = () => {}, fetchTimeout = MINUTE, canInstallDeps } = {}) {
  return exclusive(async () => {
    const result = {
      status: 'up-to-date',
      message: 'Lantern est à jour.',
      commits: [],
      files: [],
      needs: { server: false, desktop: false },
      depsPending: false,
    };
    await fetchAndMerge(root, log, fetchTimeout, result);
    result.needs = {
      server: result.files.some((f) => SERVER.test(f)),
      desktop: result.files.some((f) => DESKTOP.test(f)),
    };

    const prepared = await prepare({
      root,
      log,
      canInstallDeps: canInstallDeps ?? canInstallNow(root),
      changed: result.files,
    });
    result.depsPending = prepared.depsPending;
    if (prepared.error) Object.assign(result, { status: 'error', message: prepared.error });
    return result;
  });
}

export async function fetchAndMerge(root, log, fetchTimeout, result) {
  const skip = (status, message) => Object.assign(result, { status, message });

  try {
    await gitIn(root, ['--version']);
  } catch {
    return skip('skipped', "Git n'est pas installé : mises à jour impossibles.");
  }
  if ((await gitIn(root, ['rev-parse', '--show-toplevel']).catch(() => '')).trim() === '')
    return skip('skipped', "Ce dossier n'est pas une installation Git de Lantern : mises à jour impossibles.");
  const branch = (await gitIn(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => '')).trim();
  if (!branch) return skip('skipped', "Le dépôt n'est sur aucune branche : mise à jour ignorée.");
  if (!(await gitIn(root, ['remote', 'get-url', 'origin']).catch(() => '')).trim())
    return skip('skipped', "Le dépôt n'a pas de dépôt distant « origin ».");
  if (inProgress(root))
    return skip('skipped', 'Une opération Git est en cours dans le dossier de Lantern : mise à jour ignorée.');

  log('Recherche de mises à jour…');
  try {
    // Le code installé vient seulement des tags de version. La branche est aussi récupérée, mais seulement comme
    // référence (origin/main) : sans elle, les commits de la release paraîtraient « pas encore envoyés » et les
    // envois déjà faits depuis ce PC sembleraient à refaire. Le dossier de travail ne la suit jamais.
    await gitIn(
      root,
      [
        'fetch',
        '--quiet',
        '--force',
        '--no-tags',
        'origin',
        '+refs/tags/v*:refs/tags/v*',
        `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
      ],
      {
        timeout: fetchTimeout,
      },
    );
  } catch (err) {
    const { reason, message } = explainNetworkError(err);
    return skip(reason, message);
  }

  const release = await latestRelease(root, `refs/remotes/origin/${branch}`);
  if (!release) return skip('up-to-date', 'Aucune version publiée sur GitHub pour le moment.');
  const remote = `refs/tags/${release}^{commit}`;
  const incoming = Number((await gitIn(root, ['rev-list', '--count', `HEAD..${remote}`])).trim()) || 0;
  if (!incoming) return Object.assign(result, { message: `Lantern est à jour (version ${release.slice(1)}).` });

  const files = lines(await gitIn(root, ['diff', '--name-only', `HEAD...${remote}`]));
  const commits = lines(await gitIn(root, ['log', '--format=%h%x09%s', '-n', '30', `HEAD..${remote}`])).map((l) => {
    const [hash, ...subject] = l.split('\t');
    return { hash, subject: subject.join('\t') };
  });

  // Modifications faites sur ce PC.
  const dirty = (await gitIn(root, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']))
    .split('\0')
    .filter(Boolean)
    .map((e) => e.slice(3));
  const ahead = Number((await gitIn(root, ['rev-list', '--count', `${remote}..HEAD`])).trim()) || 0;
  // Fichiers pas encore enregistrés : la mise à jour attend qu'ils le soient. Les commits de ce PC,
  // eux, sont rejoués par-dessus la nouvelle version (annulé si les mêmes lignes ont changé).
  const dirtySet = new Set(dirty);
  const overlap = files.filter((f) => dirtySet.has(f));
  if (overlap.length) {
    const list = overlap.slice(0, 3).join(', ') + (overlap.length > 3 ? '…' : '');
    return skip(
      'skipped',
      `Mise à jour en attente : elle modifie des fichiers aussi modifiés sur ce PC (${list}). Ces fichiers sont dans le dossier de l'installation de Lantern : les remettre comme avant, puis relancer la mise à jour.`,
    );
  }

  log(`Mise à jour de Lantern vers la version ${release.slice(1)}…`);
  try {
    if (ahead) await gitIn(root, ['rebase', '--autostash', '--quiet', remote]);
    else await gitIn(root, ['merge', '--ff-only', '--quiet', remote]);
  } catch (err) {
    if (ahead) await gitIn(root, ['rebase', '--abort']).catch(() => {});
    const last = lines(err.stderr || err.message || '')
      .slice(-2)
      .join(' ');
    return skip('error', `La mise à jour vers la version ${release.slice(1)} n'a pas pu être appliquée : ${last}`);
  }
  Object.assign(result, {
    status: 'updated',
    message: `Lantern est passé à la version ${release.slice(1)}.`,
    files,
    commits,
  });
  return result;
}
