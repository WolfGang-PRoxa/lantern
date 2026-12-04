// Commandes Git (Git installé sur le PC). Depuis la version 0.11, les livres ne passent plus par Git, et depuis la 0.12
// Lantern ne se met plus à jour par Git : il ne sert plus qu'à la reprise des anciennes copies Git des livres
// (datafolder.mjs, review.mjs). Sans Git sur le PC, ces reprises sont simplement sautées.
import { execFile } from 'node:child_process';
import { ROOT, dataRoot } from './paths.mjs';

const MINUTE = 60_000;

export function git(args, { timeout = MINUTE, env = {}, cwd = dataRoot() } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      args,
      {
        cwd,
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

const tryGit = (args, opts) =>
  git(args, opts).then(
    (out) => out.trim(),
    () => '',
  );
export { tryGit };

// Branche principale de GitHub : celle de l'installation (main).
export const mainBranch = async () =>
  (await tryGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd: ROOT })) || 'main';

// Une seule opération Git à la fois (partagé avec les mises à jour de Lantern).
let queue = Promise.resolve();
export function exclusive(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}
