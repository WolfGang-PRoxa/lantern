// Envoi des modifications vers le dépôt Git (commit puis push), depuis l'interface.
// Lantern utilise le Git installé sur le PC et l'identité Git déjà configurée (nom, e-mail, connexion à GitHub).
// Le bouton n'envoie que les données des livres (books/<livre>/…) : jamais le code de Lantern.
// Les images des plans en font partie : elles passent d'un PC à l'autre comme le reste du livre.
import { execFile } from 'node:child_process';
import { ROOT } from './library.mjs';

const MINUTE = 60_000;

function httpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

export function git(args, { timeout = MINUTE, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      args,
      {
        cwd: ROOT,
        timeout,
        windowsHide: true,
        maxBuffer: 20 * 1024 * 1024,
        // Pas de pager ni d'éditeur interactif : le serveur n'a pas de console à qui poser la question.
        env: { ...process.env, GIT_PAGER: 'cat', GIT_EDITOR: 'true', GIT_MERGE_AUTOEDIT: 'no', LC_ALL: 'C', ...env },
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          return reject(error);
        }
        resolve(stdout);
      },
    );
    // Rien à lire sur l'entrée standard : une demande de mot de passe en console échoue au lieu de bloquer.
    child.stdin?.end();
  });
}

const tryGit = (args, opts) => git(args, opts).then((out) => out.trim(), () => '');

// Contenu brut (binaire) d'un fichier enregistré dans Git, ou null s'il n'y est pas.
function gitBlob(spec) {
  return new Promise((resolve) => {
    const child = execFile(
      'git',
      ['cat-file', 'blob', spec],
      { cwd: ROOT, encoding: 'buffer', timeout: MINUTE, windowsHide: true, maxBuffer: 200 * 1024 * 1024, env: { ...process.env, GIT_PAGER: 'cat', LC_ALL: 'C' } },
      (error, stdout) => resolve(error ? null : stdout),
    );
    child.stdin?.end();
  });
}

// Récupère la branche de GitHub (référence origin/<branche> seulement : le dossier de travail ne change pas).
// Au plus une fois toutes les deux minutes, et une seule à la fois même si plusieurs images manquent.
let lastFetch = 0;
let fetching = null;
function refreshRemote(branch) {
  if (fetching) return fetching;
  if (Date.now() - lastFetch < 2 * MINUTE) return Promise.resolve();
  lastFetch = Date.now();
  fetching = exclusive(() =>
    git(['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], {
      timeout: MINUTE,
      // En arrière-plan : jamais de fenêtre de connexion à GitHub (sans accès, l'image reste simplement absente).
      env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    }).catch(() => {}),
  ).finally(() => {
    fetching = null;
  });
  return fetching;
}

/**
 * Image d'un livre absente de ce PC mais déjà envoyée sur GitHub depuis un autre PC (« Commit et push ») :
 * lue directement dans Git, sur la branche de GitHub, sans toucher au dossier de travail. Elle arrive
 * ensuite pour de bon avec la prochaine version. `rel` : « <plan>/<fichier> » dans books/<livre>/images/.
 */
export async function remoteImage(slug, rel) {
  const branch = (await tryGit(['symbolic-ref', '--quiet', '--short', 'HEAD'])) || 'main';
  const spec = `refs/remotes/origin/${branch}:books/${slug}/images/${rel}`;
  const found = await gitBlob(spec);
  if (found) return found;
  // Pas encore là : GitHub a peut-être reçu l'image depuis la dernière récupération.
  await refreshRemote(branch);
  return gitBlob(spec);
}

// Une seule opération Git à la fois (partagé avec les mises à jour de Lantern).
let queue = Promise.resolve();
export function exclusive(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const STATUS_LABELS = { M: 'modifié', A: 'ajouté', D: 'supprimé', R: 'renommé', C: 'copié', T: 'modifié', U: 'en conflit', '?': 'nouveau' };

// Données d'un livre : texte, bible, storyboard, licence…
const isData = (file) => /^books\/[^/]+\/./.test(file);

function parseStatus(raw) {
  const files = [];
  for (const entry of raw.split('\0')) {
    if (!entry) continue;
    const xy = entry.slice(0, 2);
    const file = entry.slice(3);
    const code = xy === '??' ? '?' : xy.includes('U') ? 'U' : (xy[1] !== ' ' ? xy[1] : xy[0]);
    files.push({ path: file, code, label: STATUS_LABELS[code] || 'modifié' });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

async function repoState() {
  try {
    await git(['--version']);
  } catch {
    return { available: false, reason: 'no-git' };
  }
  const inside = await tryGit(['rev-parse', '--is-inside-work-tree']);
  if (inside !== 'true') return { available: false, reason: 'no-repo' };
  const top = await tryGit(['rev-parse', '--show-toplevel']);
  return { available: true, top };
}

// Commits de ce PC absents de GitHub. Ne comptent pas : ceux d'une release (tag vX.Y.Z, déjà publiés même si
// la référence origin/main est ancienne) ni ceux dont le même changement est déjà sur GitHub (rejoués par une mise à jour).
async function unpushed(ref) {
  const sha = (out) => new Set(out.split('\n').map((l) => l.trim()).filter(Boolean));
  const [mine, unreleased] = await Promise.all([
    tryGit(['rev-list', '--no-merges', '--right-only', '--cherry-pick', `${ref}...HEAD`]),
    tryGit(['rev-list', 'HEAD', '--not', ref, '--tags=v*']),
  ]);
  const notReleased = sha(unreleased);
  return [...sha(mine)].filter((c) => notReleased.has(c)).length;
}

export function gitStatus() {
  return exclusive(async () => {
    const state = await repoState();
    if (!state.available) return state;

    const [branch, raw, name, email, remoteUrl, upstream, head] = await Promise.all([
      tryGit(['symbolic-ref', '--quiet', '--short', 'HEAD']),
      git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']),
      tryGit(['config', 'user.name']),
      tryGit(['config', 'user.email']),
      tryGit(['remote', 'get-url', 'origin']),
      tryGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']),
      tryGit(['rev-parse', 'HEAD']),
    ]);

    // Commits enregistrés sur ce PC mais pas encore envoyés (par exemple après un envoi interrompu).
    let ahead = 0;
    if (branch && remoteUrl) ahead = await unpushed(upstream || `origin/${branch}`);

    const conflicts = await tryGit(['ls-files', '--unmerged']);
    const all = parseStatus(raw);

    return {
      available: true,
      branch: branch || null,
      // Dernier commit : l'onglet Édition compare le texte à cette version.
      head: head || null,
      remote: remoteUrl ? remoteUrl.replace(/\/\/[^@/]*@/, '//') : null,
      identity: name && email ? { name, email } : null,
      files: all.filter((f) => isData(f.path)),
      // Fichiers hors des livres (code…) modifiés sur ce PC : ignorés par le bouton.
      ignored: all.filter((f) => !isData(f.path)).length,
      ahead,
      blocked: conflicts ? 'conflicts' : null,
    };
  });
}

export function setIdentity({ name, email } = {}) {
  name = String(name || '').trim();
  email = String(email || '').trim();
  if (!name || !/^[^\s@]+@[^\s@]+$/.test(email)) throw httpError(400, 'Indique un nom et une adresse e-mail valides.');
  return exclusive(async () => {
    await git(['config', 'user.name', name]);
    await git(['config', 'user.email', email]);
    return { name, email };
  });
}

function explainPushError(err) {
  const text = `${err.stderr || ''}\n${err.message || ''}`;
  if (err.killed || err.signal === 'SIGTERM') return "L'envoi a pris trop de temps (connexion à GitHub ?).";
  if (/Could not resolve host|CONNECT tunnel failed|Failed to connect|Connection timed out|Connection refused/i.test(text))
    return 'Impossible de joindre GitHub. Vérifie la connexion Internet, puis réessaie.';
  if (/could not read Username|Authentication failed|terminal prompts disabled|returned error: 40[13]|Permission denied|denied to/i.test(text))
    return "GitHub a refusé la connexion. Connecte-toi à GitHub dans Paramètres (bouton ⚙ en haut à droite), puis réessaie.";
  if (/rejected|non-fast-forward|fetch first/i.test(text))
    return "GitHub contient des changements plus récents qui n'ont pas pu être récupérés automatiquement.";
  const line = (err.stderr || err.message || '').trim().split('\n').filter(Boolean).pop();
  return line || 'Erreur Git inconnue.';
}

function assertSafePaths(paths, known) {
  if (!Array.isArray(paths) || !paths.length) throw httpError(400, 'Aucun fichier sélectionné.');
  const allowed = new Set(known.map((f) => f.path));
  for (const p of paths) {
    if (typeof p !== 'string' || !allowed.has(p)) throw httpError(400, `Fichier inattendu : ${p}`);
  }
  return paths;
}

// Enregistre (commit) les fichiers choisis, récupère les changements de GitHub, puis envoie (push).
export function commitAndPush({ message, paths } = {}) {
  message = String(message || '').trim();
  return exclusive(async () => {
    const state = await repoState();
    if (!state.available) throw httpError(409, state.reason === 'no-git' ? "Git n'est pas installé sur ce PC." : "Ce dossier n'est pas un dépôt Git.");

    const branch = await tryGit(['symbolic-ref', '--quiet', '--short', 'HEAD']);
    if (!branch) throw httpError(409, "Le dépôt n'est sur aucune branche : impossible d'envoyer.");
    if (!(await tryGit(['remote', 'get-url', 'origin']))) throw httpError(409, "Le dépôt n'a pas de dépôt distant « origin ».");
    if (!(await tryGit(['config', 'user.name'])) || !(await tryGit(['config', 'user.email'])))
      throw httpError(409, 'Indique d’abord ton nom et ton e-mail Git.', { code: 'NO_IDENTITY' });

    const files = parseStatus(await git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'])).filter((f) => isData(f.path));
    let committed = null;
    if (paths && paths.length) {
      if (!message) throw httpError(400, 'Écris un message de commit.');
      assertSafePaths(paths, files);
      await git(['add', '-A', '--', ...paths]);
      await git(['commit', '--quiet', '-m', message, '--', ...paths]);
      committed = await tryGit(['rev-parse', '--short', 'HEAD']);
    }

    // Le code installé reste celui de la dernière release : on ne récupère PAS la branche dans le dossier
    // de Lantern. Si GitHub a avancé, les commits de ce PC y sont fusionnés sans toucher aux fichiers locaux.
    const later = (msg) => `${msg}${committed ? ' Le commit est enregistré sur ce PC, il partira au prochain envoi.' : ''}`;
    try {
      await git(['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { timeout: 2 * MINUTE });
    } catch (err) {
      throw httpError(502, later(explainPushError(err)), { committed });
    }
    const remote = `origin/${branch}`;
    const pending = Number(await tryGit(['rev-list', '--count', `${remote}..HEAD`])) || 0;
    if (pending) {
      // Garde-fou : des commits locaux faits à la main peuvent contenir du code ; ceux-là ne partent pas par le bouton.
      // --no-renames : un fichier de code déplacé vers books/ compte aussi par son ancien chemin.
      const outgoing = (await tryGit(['diff', '--name-only', '--no-renames', `${remote}...HEAD`])).split('\n').filter(Boolean);
      const code = outgoing.filter((f) => !isData(f));
      if (code.length)
        throw httpError(
          409,
          `Des commits de ce PC contiennent des fichiers hors des livres (${code.slice(0, 3).join(', ')}${code.length > 3 ? '…' : ''}) : le bouton n'envoie que les données des livres, l'envoi est annulé.${committed ? ' Le commit est enregistré sur ce PC.' : ''}`,
          { committed },
        );

      let target = 'HEAD';
      const behind = Number(await tryGit(['rev-list', '--count', `HEAD..${remote}`])) || 0;
      if (behind) {
        // Fusion calculée par Git sans dossier de travail (git merge-tree, Git 2.38 ou plus récent).
        let tree;
        try {
          tree = (await git(['merge-tree', '--write-tree', '--no-messages', remote, 'HEAD'])).trim().split('\n')[0];
        } catch (err) {
          const text = `${err.stderr || ''}${err.message || ''}`;
          if (/unknown option|usage: git merge-tree/i.test(text))
            throw httpError(409, later('Git est trop ancien pour cet envoi : installer la dernière version de Git pour Windows, puis réessayer.'), { committed });
          throw httpError(
            409,
            later("Les mêmes lignes ont aussi changé sur GitHub : l'envoi est annulé. Il faut fusionner à la main (git pull)."),
            { committed },
          );
        }
        const subject = (await tryGit(['log', '-1', '--format=%s', 'HEAD'])) || 'données des livres';
        target = await tryGit(['commit-tree', tree, '-p', remote, '-p', 'HEAD', '-m', `Fusionne « ${subject} » avec ${branch}`]);
        if (!target) throw httpError(500, later("La fusion avec GitHub n'a pas pu être enregistrée."), { committed });
      }
      try {
        await git(['push', '--quiet', 'origin', `${target}:refs/heads/${branch}`], { timeout: 3 * MINUTE });
      } catch (err) {
        throw httpError(502, later(explainPushError(err)), { committed });
      }
      // Le commit de fusion est maintenant sur GitHub : la référence locale le suit (le dossier de travail ne change pas).
      if (target !== 'HEAD') await tryGit(['update-ref', `refs/remotes/${remote}`, target]);
    }

    return {
      committed,
      pushed: pending,
      // Le code et les données venus de GitHub arrivent avec la prochaine release, pas par ce bouton.
      received: 0,
      restartNeeded: false,
      reloadNeeded: false,
      branch,
    };
  });
}
