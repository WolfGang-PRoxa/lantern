import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

process.env.WOLFGANG_PROXA_DIR = mkdtempSync(path.join(tmpdir(), 'wp-'));
const { supportView, setSupportHidden, setOwnerCheck } = await import('../src/server/support.mjs');
const file = path.join(process.env.WOLFGANG_PROXA_DIR, 'soutien.json');

describe('bouton Buy Me a Coffee', () => {
  it('reste affiché et non masquable pour un autre utilisateur, même si le fichier commun le masque', async () => {
    setOwnerCheck(async () => false);
    writeFileSync(file, '{ "masque": true }');
    assert.deepEqual(await supportView(), {
      url: 'https://buymeacoffee.com/wolfgang_proxa',
      hidden: false,
      canHide: false,
    });
    await assert.rejects(setSupportHidden(true), { status: 403 });
  });

  it('se masque pour le propriétaire, dans le fichier commun à toutes les applications', async () => {
    setOwnerCheck(async () => true);
    assert.equal((await setSupportHidden(false)).hidden, false);
    const view = await setSupportHidden(true);
    assert.equal(view.hidden, true);
    assert.equal(view.canHide, true);
    assert.equal(JSON.parse(readFileSync(file, 'utf-8')).masque, true);
  });

  it('ne masque rien si la reconnaissance du propriétaire échoue', async () => {
    setOwnerCheck(async () => {
      throw new Error('clé illisible');
    });
    assert.equal((await supportView()).hidden, false);
  });
});
