// Modules de l'application de bureau qui n'ont pas besoin d'Electron pour être vérifiés.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { parseCredential, ymlField: field } = require('../src/desktop/github.cjs');

const latestYml = `version: 0.12.0
files:
  - url: Lantern-Setup-0.12.0.exe
    sha512: AAAA/fichier==
    size: 123
path: Lantern-Setup-0.12.0.exe
sha512: BBBB+principal==
releaseDate: '2026-12-05T10:00:00.000Z'
`;

describe('application de bureau', () => {
  it('lit la version, le fichier et l’empreinte principale de latest.yml', () => {
    assert.equal(field(latestYml, 'version'), '0.12.0');
    assert.equal(field(latestYml, 'path'), 'Lantern-Setup-0.12.0.exe');
    assert.equal(field(latestYml, 'sha512'), 'BBBB+principal==');
    assert.equal(field(latestYml, 'releaseDate'), '2026-12-05T10:00:00.000Z');
  });

  it('lit le jeton renvoyé par git credential fill', () => {
    const cred = parseCredential('protocol=https\nhost=github.com\nusername=moi\npassword=gho_abc=def\n');
    assert.equal(cred.username, 'moi');
    assert.equal(cred.password, 'gho_abc=def');
  });
});
