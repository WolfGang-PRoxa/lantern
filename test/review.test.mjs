// Relecture : repères des lignes modifiées depuis la dernière relecture (texte de référence propre à ce PC).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { setDataRoot, dataRoot } from '../src/server/paths.mjs';
import { referenceChapters, markReviewed } from '../src/server/review.mjs';

let tmp;
let previous;
const texte = () => path.join(tmp, 'books', 'livre', 'texte.md');

before(async () => {
  previous = dataRoot();
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-relecture-'));
  await fs.mkdir(path.join(tmp, 'books', 'livre'), { recursive: true });
  await fs.writeFile(path.join(tmp, 'books', 'livre', 'book.json'), JSON.stringify({ text: 'texte.md' }));
  await fs.writeFile(texte(), '# Un\n\nPremière ligne.\n\n# Deux\n\nAutre chapitre.\n');
  setDataRoot(tmp);
});

after(async () => {
  setDataRoot(previous);
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('relecture', () => {
  it('prend le texte actuel comme référence la première fois', async () => {
    const ref = await referenceChapters('livre');
    assert.equal(ref.available, true);
    assert.deepEqual(
      ref.chapters.map((c) => c.title),
      ['Un', 'Deux'],
    );
    assert.ok(ref.chapters[0].lines.includes('Première ligne.'));
  });

  it('garde la référence quand le texte change, jusqu’à « Marquer comme relu »', async () => {
    await fs.writeFile(texte(), '# Un\n\nPremière ligne, revue.\n\n# Deux\n\nAutre chapitre.\n');
    const ref = await referenceChapters('livre');
    assert.ok(ref.chapters[0].lines.includes('Première ligne.'), 'la référence ne suit pas le texte');

    const reviewed = await markReviewed('livre');
    assert.ok(reviewed.chapters[0].lines.includes('Première ligne, revue.'));
    assert.ok((await referenceChapters('livre')).chapters[0].lines.includes('Première ligne, revue.'));
  });

  it('range la référence dans .lantern, hors des livres synchronisés', async () => {
    const file = path.join(tmp, '.lantern', 'relecture', 'livre', 'texte.md');
    assert.match(await fs.readFile(file, 'utf-8'), /revue/);
  });
});
