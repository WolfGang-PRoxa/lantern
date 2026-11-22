// Import d'un fichier texte comme nouveau livre : .txt, .md, .docx (Word) ou .odt (LibreOffice).
// Le texte est repris tel quel ; seule la mise en forme est convertie (italique → *texte*, comme dans Lantern).
import path from 'node:path';
import zlib from 'node:zlib';

export const IMPORT_EXTENSIONS = ['.txt', '.md', '.markdown', '.docx', '.odt'];

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// ----- Texte brut -----

function decodeText(buffer) {
  // UTF-8 (avec ou sans BOM), UTF-16 avec BOM, sinon Windows-1252 (anciens fichiers Windows).
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer.subarray(2));
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

// ----- Archives ZIP (.docx, .odt) -----

const MAX_ENTRY = 256 * 1024 * 1024;

function readZip(buffer) {
  // Fin du répertoire central : signature 0x06054b50, cherchée en partant de la fin.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65_557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw fail('Fichier illisible : ce n’est pas un document Word ou LibreOffice valide.');
  const count = buffer.readUInt16LE(eocd + 10);
  let p = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count && buffer.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buffer.readUInt16LE(p + 10);
    const size = buffer.readUInt32LE(p + 20);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const local = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf-8', p + 46, p + 46 + nameLen);
    entries.set(name, { method, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.local + 30 + buffer.readUInt16LE(e.local + 26) + buffer.readUInt16LE(e.local + 28);
    const data = buffer.subarray(start, start + e.size);
    if (e.method === 0) return data.toString('utf-8');
    // Plafond de décompression : un document piégé (« bombe zip ») ne peut pas saturer la mémoire.
    if (e.method === 8) {
      try {
        return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY }).toString('utf-8');
      } catch (err) {
        if (err.code === 'ERR_BUFFER_TOO_LARGE' || err.code === 'ERR_OUT_OF_RANGE')
          throw fail('Document trop volumineux une fois décompressé.', 413);
        throw fail('Document illisible : contenu compressé invalide.');
      }
    }
    throw fail('Compression non prise en charge dans ce document.');
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#'
      ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
      : (ENTITIES[e] ?? m),
  );

// Assemble des morceaux { text, italic } en une ligne, l'italique entre astérisques (espaces laissés à l'extérieur).
function joinRuns(runs) {
  const merged = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.italic === r.italic) last.text += r.text;
    else merged.push({ ...r });
  }
  return merged
    .map((r) => {
      if (!r.italic || !r.text.trim()) return r.text;
      const m = r.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return `${m[1]}*${m[2]}*${m[3]}`;
    })
    .join('');
}

const tagValue = (xml, tag) => {
  const m = xml?.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? unescapeXml(m[1]).trim() : '';
};

function readDocx(buffer) {
  const zip = readZip(buffer);
  const xml = zip('word/document.xml');
  if (!xml) throw fail('Document Word illisible (word/document.xml absent).');
  const body = xml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? xml;
  const lines = [];
  for (const para of body.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) ?? []) {
    const runs = [];
    for (const run of para.match(/<w:r[ >][\s\S]*?<\/w:r>/g) ?? []) {
      const props = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? '';
      const flag = props.match(/<w:i(?:\s+w:val="([^"]*)")?\s*\/>/);
      const italic = !!flag && !['0', 'false', 'off'].includes(flag[1] ?? '');
      let text = '';
      for (const piece of run.match(
        /<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:t\/>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>|<w:noBreakHyphen\/>/g,
      ) ?? []) {
        if (piece.startsWith('<w:tab')) text += '\t';
        else if (piece.startsWith('<w:br') || piece.startsWith('<w:cr')) text += '\n';
        else if (piece.startsWith('<w:noBreakHyphen')) text += '‑';
        else text += unescapeXml(piece.replace(/^<w:t(?:\s[^>]*)?>|<\/w:t>$|^<w:t\/>$/g, ''));
      }
      runs.push({ text, italic });
    }
    lines.push(...joinRuns(runs).split('\n'));
  }
  const core = zip('docProps/core.xml');
  return { lines, title: tagValue(core, 'dc:title'), author: tagValue(core, 'dc:creator') };
}

function readOdt(buffer) {
  const zip = readZip(buffer);
  const xml = zip('content.xml');
  if (!xml) throw fail('Document LibreOffice illisible (content.xml absent).');
  // Styles automatiques en italique (T1, P3…), pour garder l'italique des passages concernés.
  const italicStyles = new Set();
  for (const m of xml.matchAll(/<style:style\s[^>]*style:name="([^"]+)"[^>]*>([\s\S]*?)<\/style:style>/g)) {
    if (/fo:font-style="italic"/.test(m[2])) italicStyles.add(m[1]);
  }
  const body = xml.match(/<office:text[^>]*>([\s\S]*)<\/office:text>/)?.[1] ?? '';
  const lines = [];
  for (const para of body.match(/<text:(p|h)\b[^>]*\/>|<text:(p|h)\b[^>]*>[\s\S]*?<\/text:\2>/g) ?? []) {
    const open = para.match(/^<text:(?:p|h)\b([^>]*)>/)?.[1] ?? '';
    const paraItalic = italicStyles.has(open.match(/text:style-name="([^"]+)"/)?.[1]);
    const runs = [];
    const stack = [paraItalic];
    // Parcours simple des balises : spans (italique ou non), espaces, tabulations et retours à la ligne.
    for (const tok of para.replace(/^<text:(?:p|h)\b[^>]*>|<\/text:(?:p|h)>$/g, '').match(/<[^>]+>|[^<]+/g) ?? []) {
      const italic = stack[stack.length - 1];
      if (!tok.startsWith('<')) runs.push({ text: unescapeXml(tok), italic });
      else if (tok.startsWith('<text:span')) {
        const style = tok.match(/text:style-name="([^"]+)"/)?.[1];
        if (!tok.endsWith('/>')) stack.push(style && italicStyles.has(style) ? true : italic);
      } else if (tok === '</text:span>') {
        if (stack.length > 1) stack.pop();
      } else if (tok.startsWith('<text:s'))
        runs.push({ text: ' '.repeat(Number(tok.match(/text:c="(\d+)"/)?.[1] || 1)), italic });
      else if (tok.startsWith('<text:tab')) runs.push({ text: '\t', italic });
      else if (tok.startsWith('<text:line-break')) runs.push({ text: '\n', italic });
    }
    lines.push(...joinRuns(runs).split('\n'));
  }
  const meta = zip('meta.xml');
  return {
    lines,
    title: tagValue(meta, 'dc:title'),
    author: tagValue(meta, 'meta:initial-creator') || tagValue(meta, 'dc:creator'),
  };
}

/** Lit un fichier importé : { text, title, author } (titre et auteur seulement s'ils figurent dans le document). */
export function readImport(buffer, filename) {
  const ext = path.extname(filename || '').toLowerCase();
  if (!IMPORT_EXTENSIONS.includes(ext)) throw fail(`Format non pris en charge (${IMPORT_EXTENSIONS.join(', ')}).`, 415);
  if (!buffer?.length) throw fail('Le fichier est vide.');
  let result;
  if (ext === '.docx') result = readDocx(buffer);
  else if (ext === '.odt') result = readOdt(buffer);
  else result = { lines: decodeText(buffer).split(/\r\n|\r|\n/), title: '', author: '' };
  const lines = result.lines.map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  return { text: lines.join('\n'), title: result.title, author: result.author };
}
