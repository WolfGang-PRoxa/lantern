import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { describeStoryboard, describeText } from '../src/server/changes.mjs';

const text = (...chapters) => chapters.flatMap(([title, ...body]) => [title, ...body]);

describe('résumé du texte pour le message de commit', () => {
  it('dit qu’un chapitre a été renommé, sous son ancien nom', () => {
    const d = describeText(
      text(['Chapitre 1 : Mission', 'a', 'b'], ['Chapitre 2', 'c']),
      text(['# Le départ', 'a', 'b'], ['Chapitre 2', 'c']),
    );
    assert.equal(d.short, 'texte (chapitre 1 renommé)');
    assert.deepEqual(d.lines, ['Chapitre 1 : Mission (renommé en « Le départ »)']);
  });

  it('reconnaît un chapitre renommé et modifié à sa place', () => {
    const d = describeText(text(['Prologue', 'a'], ['Chapitre 1', 'b']), text(['Prologue', 'a'], ['# Fuite', 'b2']));
    assert.deepEqual(d.lines, ['Chapitre 1 (renommé en « Fuite », 1 paragraphe retouché)']);
  });

  it('garde le résumé habituel des chapitres modifiés', () => {
    const d = describeText(
      text(['Chapitre 1', 'a'], ['Chapitre 2', 'b']),
      text(['Chapitre 1', 'a', 'x'], ['Chapitre 2', 'b2']),
    );
    assert.equal(d.short, 'texte (chapitres 1 et 2)');
  });
});

describe('résumé du storyboard pour le message de commit', () => {
  const scene = (id, title, lines, shots = []) => ({ id, title, place: '', moment: '', lines, note: '', shots });
  const where = (line) => (line >= 10 ? 'chapitre 2' : 'chapitre 1');

  it('nomme les scènes ajoutées, avec leur chapitre', () => {
    const d = describeStoryboard(
      { scenes: [scene('S01', 'Ouverture', [1, 4])], remarks: [] },
      { scenes: [scene('S01', 'Ouverture', [1, 4]), scene('S02', 'Le hangar', [12, 20])], remarks: [] },
      where,
    );
    assert.equal(d.short, 'storyboard (scène S02 ajoutée)');
    assert.deepEqual(d.lines, ['Storyboard : scène S02 « Le hangar » (chapitre 2) ajoutée']);
  });

  it('détaille les scènes modifiées et retirées', () => {
    const d = describeStoryboard(
      { scenes: [scene('S01', 'Ouverture', [1, 4]), scene('S02', 'Hangar', [12, 20])], remarks: [] },
      { scenes: [scene('S01', 'Prologue', [1, 6])], remarks: [] },
      where,
    );
    assert.equal(d.short, 'storyboard (scène S02 retirée et scène S01 modifiée)');
    assert.deepEqual(d.lines, [
      'Storyboard : scène S02 « Hangar » retirée',
      'Storyboard : scène S01 « Prologue » (titre, lignes) modifiée',
    ]);
  });

  it('compte les scènes quand il y en a plusieurs', () => {
    const d = describeStoryboard(
      { scenes: [], remarks: [] },
      { scenes: [scene('S01', 'A', [1, 2]), scene('S02', 'B', [11, 12])], remarks: [] },
      where,
    );
    assert.equal(d.short, 'storyboard (2 scènes ajoutées)');
    assert.deepEqual(d.lines, ['Storyboard : scènes S01 « A » (chapitre 1) et S02 « B » (chapitre 2) ajoutées']);
  });
});
