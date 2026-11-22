// Recherche dans le texte d'un livre, sans tenir compte des majuscules, des accents ni des variantes
// typographiques (’ et ', espaces insécables, œ…). Les positions renvoyées sont celles du texte original.

export type Match = { line: number; start: number; end: number };

const SPECIAL: Record<string, string> = {
  '’': "'",
  '‘': "'",
  ʼ: "'",
  '`': "'",
  '´': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '\t': ' ',
  œ: 'oe',
  Œ: 'oe',
  æ: 'ae',
  Æ: 'ae',
  ß: 'ss',
  '–': '-',
  '‑': '-',
  '…': '...',
};

function foldChar(c: string): string {
  const special = SPECIAL[c];
  if (special) return special;
  return c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function fold(text: string): string {
  let out = '';
  for (const c of text) out += foldChar(c);
  return out;
}

export type Folded = { text: string; map: number[] };

// Texte « replié » et, pour chacun de ses caractères, la position correspondante dans l'original.
export function foldWithMap(text: string): Folded {
  let out = '';
  const map: number[] = [];
  let i = 0;
  for (const c of text) {
    const f = foldChar(c);
    out += f;
    for (let k = 0; k < f.length; k++) map.push(i);
    i += c.length;
  }
  map.push(i);
  return { text: out, map };
}

export function findIn(folded: Folded, query: string): { start: number; end: number }[] {
  const q = fold(query);
  if (!q.trim()) return [];
  const out: { start: number; end: number }[] = [];
  let from = 0;
  for (;;) {
    const at = folded.text.indexOf(q, from);
    if (at < 0) break;
    const start = folded.map[at];
    const last = folded.map[at + q.length - 1];
    // Fin : juste après le dernier caractère original couvert.
    let end = last + 1;
    while (end < folded.map[folded.map.length - 1] && folded.map.indexOf(end) === -1) end++;
    out.push({ start, end });
    from = at + q.length;
  }
  return out;
}

// Toutes les occurrences, ligne par ligne (lignes numérotées à partir de 1).
export function findAll(folded: Folded[], query: string, firstLine = 1): Match[] {
  if (!fold(query).trim()) return [];
  const out: Match[] = [];
  folded.forEach((f, i) => {
    for (const r of findIn(f, query)) out.push({ line: firstLine + i, ...r });
  });
  return out;
}

// Retrouve un passage cité : à la ligne indiquée ou dans les lignes voisines (le texte a pu bouger depuis),
// sinon l'occurrence la plus proche dans tout le texte. null si le passage n'existe plus.
export function locate(lines: string[], line: number, text: string, radius = 40): Match | null {
  if (!text.trim()) return null;
  for (let d = 0; d <= radius; d++) {
    for (const n of d ? [line - d, line + d] : [line]) {
      if (n < 1 || n > lines.length) continue;
      const [hit] = findIn(foldWithMap(lines[n - 1]), text);
      if (hit) return { line: n, ...hit };
    }
  }
  let best: Match | null = null;
  lines.forEach((l, i) => {
    const n = i + 1;
    if (Math.abs(n - line) <= radius || (best && Math.abs(best.line - line) <= Math.abs(n - line))) return;
    const [hit] = findIn(foldWithMap(l), text);
    if (hit) best = { line: n, ...hit };
  });
  return best;
}

// Liens vers le texte dans les remarques : [texte affiché](L15) ou [texte affiché](L15 "passage à surligner").
export type TextLink = { label: string; line: number; text: string };
export const LINK = /\[([^\]]+)\]\(L(\d+)(?:-\d+)?(?:\s+"([^"]*)")?\)/g;

export function parseLinks(text: string): (string | TextLink)[] {
  const out: (string | TextLink)[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push({ label: m[1], line: Number(m[2]), text: m[3] ?? m[1] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
