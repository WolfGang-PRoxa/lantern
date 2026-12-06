import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import zlib from 'node:zlib';

import { readImport } from '../src/server/importers.mjs';

// Archive ZIP minimale (fichiers compressés en « deflate »), comme un .docx ou un .odt.
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf-8');
    const data = zlib.deflateRawSync(Buffer.from(content, 'utf-8'));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe('readImport', () => {
  it('lit un texte UTF-8 avec BOM et retire les lignes vides du début et de la fin', () => {
    const buffer = Buffer.from('﻿\r\nPrologue\r\nLa nuit tombe.   \r\n\r\nChapitre 1\r\n\r\n\r\n', 'utf-8');
    const result = readImport(buffer, 'roman.txt');
    assert.equal(result.text, 'Prologue\nLa nuit tombe.\n\nChapitre 1');
    assert.equal(result.title, '');
    assert.equal(result.author, '');
  });

  it('reconnaît l’UTF-16 avec BOM et le Windows-1252', () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Été', 'utf16le')]);
    assert.equal(readImport(utf16, 'a.md').text, 'Été');
    const cp1252 = Buffer.from([0x92, 0x45, 0x74, 0xe9, 0x92]); // ’Eté’
    assert.equal(readImport(cp1252, 'a.txt').text, '’Eté’');
  });

  it('refuse un format inconnu et un fichier vide', () => {
    assert.throws(() => readImport(Buffer.from('x'), 'roman.pdf'), { status: 415 });
    assert.throws(() => readImport(Buffer.alloc(0), 'roman.txt'), { status: 400 });
  });

  it('lit un document Word : paragraphes, italique, titre et auteur', () => {
    const buffer = zip({
      'word/document.xml':
        '<w:document><w:body>' +
        '<w:p><w:r><w:t>Chapitre 1</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t xml:space="preserve">Il lut </w:t></w:r>' +
        '<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">Les Misérables </w:t></w:r>' +
        '<w:r><w:t>d&apos;une traite.</w:t></w:r></w:p>' +
        '<w:p/>' +
        '</w:body></w:document>',
      'docProps/core.xml':
        '<cp:coreProperties><dc:title>Mon roman</dc:title><dc:creator>A. Auteur</dc:creator></cp:coreProperties>',
    });
    const result = readImport(buffer, 'roman.docx');
    assert.equal(result.text, "Chapitre 1\nIl lut *Les Misérables* d'une traite.");
    assert.equal(result.title, 'Mon roman');
    assert.equal(result.author, 'A. Auteur');
  });

  it('lit un document LibreOffice : styles en italique et spans imbriqués', () => {
    const buffer = zip({
      'content.xml':
        '<office:document-content><office:automatic-styles>' +
        '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>' +
        '</office:automatic-styles><office:body><office:text>' +
        '<text:h text:outline-level="1">Prologue</text:h>' +
        '<text:p>Un <text:span text:style-name="T1">mot<text:s text:c="2"/>penché</text:span> puis droit.</text:p>' +
        '</office:text></office:body></office:document-content>',
      'meta.xml': '<office:meta><meta:initial-creator>B. Autrice</meta:initial-creator></office:meta>',
    });
    const result = readImport(buffer, 'roman.odt');
    assert.equal(result.text, 'Prologue\nUn *mot  penché* puis droit.');
    assert.equal(result.author, 'B. Autrice');
  });

  it('signale un document Word qui n’est pas une archive', () => {
    assert.throws(() => readImport(Buffer.alloc(64, 1), 'roman.docx'), { status: 400 });
  });
});
