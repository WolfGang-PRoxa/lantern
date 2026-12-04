// Accès aux releases de Lantern sur GitHub.
// Tant que le dépôt est privé, il faut un jeton : celui que Git garde déjà pour github.com sur ce PC (Git Credential
// Manager, Gestionnaire d'identifiants de Windows), lu sans jamais ouvrir de fenêtre. Une fois le dépôt public, aucun
// jeton n'est nécessaire et celui-ci n'est plus lu.
const { execFile } = require('node:child_process');

const OWNER = 'WolfGang-PRoxa';
const REPO = 'lantern';

function parseCredential(out) {
  const data = {};
  for (const line of String(out).split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) data[line.slice(0, i)] = line.slice(i + 1);
  }
  return data;
}

/** Jeton GitHub enregistré pour Git sur ce PC, ou null (Git absent, aucun compte enregistré). */
function githubToken() {
  return new Promise((resolve) => {
    const child = execFile(
      'git',
      ['credential', 'fill'],
      {
        timeout: 15_000,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' },
      },
      (error, stdout) => resolve(error ? null : parseCredential(stdout).password || null),
    );
    child.on('error', () => resolve(null));
    child.stdin?.on('error', () => {});
    child.stdin?.end('protocol=https\nhost=github.com\n\n');
  });
}

// Valeur d'un champ de premier niveau de latest.yml (version, path, sha512…), sans bibliothèque YAML.
const ymlField = (yml, name) => (String(yml).match(new RegExp(`^${name}:\\s*['"]?([^'"\\s]+)`, 'm')) || [])[1] || null;

module.exports = { OWNER, REPO, githubToken, parseCredential, ymlField };
