import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { changesBetween, compareVersions } from '../src/server/changelog.mjs';

const sample = `# Historique

## [Unreleased]

## [0.13.0] - 2026-12-20

Treize.

## [0.12.1] - 2026-12-10

Douze un.

## [0.12.0] - 2026-12-05

Douze.

## [0.11.0] - 2026-11-29

Onze.
`;

describe('nouveautés après une mise à jour', () => {
  it('compare les versions nombre par nombre', () => {
    assert.ok(compareVersions('0.12.0', '0.11.9') > 0);
    assert.ok(compareVersions('0.9.0', '0.10.0') < 0);
    assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  });

  it('donne les versions installées depuis la dernière vue, la plus récente en premier', () => {
    const versions = changesBetween(sample, '0.11.0', '0.12.1').map((s) => s.version);
    assert.deepEqual(versions, ['0.12.1', '0.12.0']);
  });

  it('ignore la section Unreleased et les versions plus récentes que celle installée', () => {
    const versions = changesBetween(sample, '0.12.1', '0.12.1').map((s) => s.version);
    assert.deepEqual(versions, []);
    assert.equal(changesBetween(sample, '0.12.0', '0.13.0')[0].heading, '[0.13.0] - 2026-12-20');
  });
});
