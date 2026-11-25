import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { addChapter, getBook, headingFor, headingTitle, renameChapter, splitChapters } from '../src/server/library.mjs';
import { setDataRoot } from '../src/server/paths.mjs';

describe('titres de chapitre', () => {
  it('reconnaît les titres habituels et les titres libres après « # »', () => {
    assert.equal(headingTitle('Chapitre 1 : Mission d’Amiral'), 'Chapitre 1 : Mission d’Amiral');
    assert.equal(headingTitle('Exposition :'), 'Exposition');
    assert.equal(headingTitle('# Le départ'), 'Le départ');
    assert.equal(headingTitle('#   Le départ :  '), 'Le départ');
    assert.equal(headingTitle('## Sous-partie'), null);
    assert.equal(headingTitle('#hashtag'), null);
    assert.equal(headingTitle('Le départ'), null);
  });

  it('écrit un titre libre après « # », un titre reconnu tel quel', () => {
    assert.equal(headingFor('Le départ'), '# Le départ');
    assert.equal(headingFor('Chapitre 2 : Le Scan Annuel'), 'Chapitre 2 : Le Scan Annuel');
    assert.equal(headingFor('Prologue'), 'Prologue');
  });

  it('découpe un texte mêlant les deux sortes de titres', () => {
    const chapters = splitChapters(['Prologue', 'a', '# Le départ', 'b', 'c', 'Chapitre 2', 'd']);
    assert.deepEqual(
      chapters.map((c) => [c.title, c.headingLine, c.startLine, c.endLine]),
      [
        ['Prologue', 1, 2, 2],
        ['Le départ', 3, 4, 5],
        ['Chapitre 2', 6, 7, 7],
      ],
    );
  });
});

describe('renommer un chapitre', () => {
  let dir;
  const file = () => path.join(dir, 'books', 'essai', 'essai.txt');

  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lantern-chapitres-'));
    await fs.mkdir(path.join(dir, 'books', 'essai'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'books', 'essai', 'book.json'),
      JSON.stringify({ title: 'Essai', text: 'essai.txt' }),
    );
    await fs.writeFile(file(), 'Essai\r\n\r\nChapitre 1 : Début\r\nTexte un.\r\nChapitre 2\r\nTexte deux.\r\n');
    setDataRoot(dir);
  });
  after(() => fs.rm(dir, { recursive: true, force: true }));

  it('remplace seulement la ligne de titre, « Chapitre 1 » compris', async () => {
    const book = await renameChapter('essai', 0, { original: 'Chapitre 1 : Début', title: 'Le départ' });
    assert.deepEqual(
      book.chapters.map((c) => c.title),
      ['Le départ', 'Chapitre 2'],
    );
    assert.equal(
      await fs.readFile(file(), 'utf-8'),
      'Essai\r\n\r\n# Le départ\r\nTexte un.\r\nChapitre 2\r\nTexte deux.\r\n',
    );
  });

  it('refuse un titre vide ou un chapitre déjà renommé ailleurs', async () => {
    await assert.rejects(renameChapter('essai', 1, { original: 'Chapitre 2', title: '  ' }), { status: 400 });
    await assert.rejects(renameChapter('essai', 0, { original: 'Chapitre 1 : Début', title: 'Autre' }), {
      status: 409,
    });
  });

  it('numérote un nouveau chapitre après les chapitres renommés', async () => {
    await renameChapter('essai', 1, { original: 'Chapitre 2', title: 'Retour' });
    const book = await addChapter('essai');
    assert.equal(book.chapters.at(-1).title, 'Chapitre 3');
    assert.equal((await getBook('essai')).chapters.length, 3);
  });
});
