import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { changelogSection, releaseNotes } from '../scripts/release-notes.mjs';

const sample = `# Changelog

## [Unreleased]

### Added

- Rien encore.

## [1.2.0] - 2026-11-21

Résumé.

### Fixed

- Une correction.

## [1.1.0] - 2026-11-20

### Added

- Une fonction.
`;

describe('notes de release', () => {
  it('extrait la section d’une version, sans son titre ni la suivante', () => {
    assert.equal(changelogSection(sample, '1.2.0'), 'Résumé.\n\n### Fixed\n\n- Une correction.');
    assert.equal(changelogSection(sample, '1.1.0'), '### Added\n\n- Une fonction.');
  });

  it('renvoie null pour une version absente', () => {
    assert.equal(changelogSection(sample, '1.0.0'), null);
    assert.equal(changelogSection(sample, '1.2'), null);
    assert.equal(releaseNotes(sample, '9.9.9'), null);
  });

  it('ajoute les consignes d’installation avec le nom de l’installeur', () => {
    assert.match(releaseNotes(sample, '1.2.0'), /Lantern-Setup-1\.2\.0\.exe/);
  });

  it('trouve la version de package.json dans CHANGELOG.md et CHANGELOG.fr.md', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    for (const file of ['../CHANGELOG.md', '../CHANGELOG.fr.md']) {
      const changelog = readFileSync(new URL(file, import.meta.url), 'utf8');
      assert.ok(changelogSection(changelog, version), `${file} : section ${version} manquante`);
      assert.ok(changelogSection(changelog, 'Unreleased') !== null, `${file} : section Unreleased manquante`);
    }
  });
});
