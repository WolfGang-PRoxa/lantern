// Ce qui a changé dans les données des livres depuis le dernier commit (HEAD) :
// - le texte de chaque chapitre au dernier commit, pour marquer dans Édition les lignes modifiées ;
// - un résumé lisible des changements, pour proposer un message de commit qui dit ce qui a été fait.
import fs from 'node:fs/promises';
import path from 'node:path';
import { bookDir, splitChapters } from './library.mjs';
import { dataRoot, inDrive } from './paths.mjs';
import { git } from './git.mjs';

const toLines = (raw) => {
  const text = raw.replace(/\r\n/g, '\n');
  return (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n');
};

// Contenu d'un fichier au dernier commit (chemin depuis la racine du dépôt), ou null s'il n'y était pas.
async function atHead(rel) {
  try {
    return await git(['show', `HEAD:${rel}`]);
  } catch {
    return null;
  }
}

const existsAtHead = (rel) =>
  git(['cat-file', '-e', `HEAD:${rel}`]).then(
    () => true,
    () => false,
  );
const exists = (rel) =>
  fs.stat(path.join(dataRoot(), rel)).then(
    (st) => st.isFile(),
    () => false,
  );

async function current(rel) {
  return fs.readFile(path.join(dataRoot(), rel), 'utf-8').catch(() => null);
}

const parse = (raw) => {
  try {
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
};

async function bookMeta(slug) {
  return parse(await fs.readFile(path.join(bookDir(slug), 'book.json'), 'utf-8').catch(() => null)) || {};
}

const chaptersOf = (lines) =>
  splitChapters(lines).map((c) => ({ title: c.title, lines: lines.slice(c.startLine - 1, c.endLine) }));

/** Texte de chaque chapitre au dernier commit : { available, chapters: [{ title, lines }] }. */
export async function committedChapters(slug) {
  const meta = await bookMeta(slug);
  if (!meta.text || inDrive()) return { available: false, chapters: [] };
  try {
    await git(['rev-parse', '--verify', '--quiet', 'HEAD']);
  } catch {
    return { available: false, chapters: [] };
  }
  const raw = await atHead(`books/${slug}/${path.basename(meta.text)}`);
  // Fichier absent du dernier commit : tout le texte est nouveau.
  return { available: true, chapters: raw == null ? [] : chaptersOf(toLines(raw)) };
}

// ----- Résumé des changements -----

const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

function list(items, max = 3) {
  if (items.length <= max)
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : items[0] || '';
  return `${items.slice(0, max).join(', ')} et ${items.length - max} autre${items.length - max > 1 ? 's' : ''}`;
}

// Paragraphes (lignes non vides) ajoutés et retirés entre deux versions d'un chapitre.
function paragraphChanges(before, after) {
  const count = (lines) => {
    const m = new Map();
    for (const l of lines) if (l.trim()) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const a = count(before);
  const b = count(after);
  let added = 0;
  let removed = 0;
  for (const [l, n] of b) added += Math.max(0, n - (a.get(l) || 0));
  for (const [l, n] of a) removed += Math.max(0, n - (b.get(l) || 0));
  return { added, removed };
}

// Nom court d'un chapitre : « chapitre 3 », « Prologue », ou son titre libre entre guillemets.
function chapterLabel(title) {
  const n = title.match(/^chap(?:itre)?\.?\s*(\d+)\b/i)?.[1];
  if (n) return { label: `chapitre ${n}`, number: n };
  const part = title.match(/^(Exposition|Prologue|[ÉE]pilogue)\b/i)?.[1];
  return { label: part || `« ${clip(title)} »`, number: null };
}

const clip = (text, max = 50) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// Associe chaque chapitre actuel à sa version du dernier commit : même titre, sinon même texte (chapitre renommé),
// sinon même position (chapitre renommé et modifié) ; -1 pour un nouveau chapitre.
function matchChapters(old, now) {
  const used = new Set();
  const match = now.map(() => -1);
  const take = (i, j) => {
    match[i] = j;
    used.add(j);
  };
  const gone = (o) => !now.some((n) => n.title === o.title);
  now.forEach((c, i) => {
    const j = old.findIndex((o, k) => !used.has(k) && o.title === c.title);
    if (j >= 0) take(i, j);
  });
  now.forEach((c, i) => {
    if (match[i] >= 0) return;
    const body = c.lines.join('\n');
    const j = old.findIndex((o, k) => !used.has(k) && gone(o) && o.lines.join('\n') === body);
    if (j >= 0) take(i, j);
  });
  now.forEach((c, i) => {
    if (match[i] < 0 && old[i] && !used.has(i) && gone(old[i])) take(i, i);
  });
  return { match, used };
}

export function describeText(before, after) {
  const old = chaptersOf(before);
  const now = chaptersOf(after);
  const { match, used } = matchChapters(old, now);
  const changed = [];
  now.forEach((c, i) => {
    if (match[i] < 0) {
      changed.push({ title: c.title, ...chapterLabel(c.title), detail: 'nouveau chapitre' });
      return;
    }
    const o = old[match[i]];
    const renamed = o.title !== c.title;
    const parts = renamed ? [`renommé en « ${c.title} »`] : [];
    if (o.lines.join('\n') !== c.lines.join('\n')) {
      const { added, removed } = paragraphChanges(o.lines, c.lines);
      const edited = Math.min(added, removed);
      const start = parts.length;
      if (edited) parts.push(`${plural(edited, 'paragraphe retouché', 'paragraphes retouchés')}`);
      const noun = (n, verb) => `${plural(n, `paragraphe ${verb}`, `paragraphes ${verb}s`)}`;
      if (added > edited) parts.push(edited ? `${plural(added - edited, 'ajouté')}` : noun(added, 'ajouté'));
      if (removed > edited)
        parts.push(edited || added > edited ? `${plural(removed - edited, 'retiré')}` : noun(removed, 'retiré'));
      if (parts.length === start) parts.push('mise en forme');
    }
    if (!parts.length) return;
    // Un chapitre renommé est désigné par son ancien nom (« chapitre 3 renommé »).
    const name = chapterLabel(renamed ? o.title : c.title);
    changed.push({
      title: renamed ? o.title : c.title,
      label: renamed ? `${name.label} renommé` : name.label,
      number: renamed ? null : name.number,
      detail: parts.join(', '),
    });
  });
  old.forEach(
    (o, j) => !used.has(j) && changed.push({ title: o.title, ...chapterLabel(o.title), detail: 'chapitre retiré' }),
  );
  if (!changed.length)
    return before.join('\n') === after.join('\n')
      ? null
      : { short: 'texte (mise en forme)', lines: ['Texte : mise en forme hors chapitres.'] };
  // Dans le sujet, « Chapitre 3 : Le titre » devient « chapitre 3 ».
  const named = changed.every((c) => c.number)
    ? `${changed.length > 1 ? 'chapitres' : 'chapitre'} ${list(changed.map((c) => c.number))}`
    : list(changed.map((c) => c.label));
  return {
    short: changed.length > 3 ? `texte (${changed.length} chapitres)` : `texte (${named})`,
    lines: changed.map((c) => `${c.title} (${c.detail})`),
  };
}

const STATUS = { 'a-trier': 'à trier', gardee: 'gardée', favorite: 'favorite', rejetee: 'rejetée' };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const SCENE_FIELDS = { title: 'titre', place: 'lieu', moment: 'moment', lines: 'lignes' };

// `where(ligne)` : nom court du chapitre où se trouve une ligne du texte actuel (ou '' s'il est inconnu).
export function describeStoryboard(before, after, where = () => '') {
  const b = before || { scenes: [], remarks: [] };
  const a = after || { scenes: [], remarks: [] };
  const oldScenes = new Map((b.scenes || []).map((s) => [s.id, s]));
  const newIds = new Set((a.scenes || []).map((s) => s.id));
  const r = {
    scenesAdded: [],
    scenesRemoved: [],
    sceneNotes: [],
    sceneEdits: [],
    shotsAdded: [],
    shotsRemoved: [],
    shotNotes: [],
    prompts: [],
    shotEdits: [],
    imagesAdded: 0,
    imagesRemoved: 0,
    sorted: {},
  };
  for (const s of a.scenes || []) {
    const o = oldScenes.get(s.id);
    if (!o) {
      r.scenesAdded.push(s);
      continue;
    }
    if (!same(o.note, s.note)) r.sceneNotes.push(s.id);
    const fields = Object.keys(SCENE_FIELDS).filter((k) => !same(o[k], s[k]));
    if (fields.length) r.sceneEdits.push({ scene: s, fields });
    const oldShots = new Map((o.shots || []).map((p) => [p.id, p]));
    const newShots = new Set((s.shots || []).map((p) => p.id));
    for (const p of s.shots || []) {
      const q = oldShots.get(p.id);
      if (!q) {
        r.shotsAdded.push(p.id);
        continue;
      }
      if (!same(q.note, p.note)) r.shotNotes.push(p.id);
      if (!same(q.prompt, p.prompt)) r.prompts.push(p.id);
      if (['number', 'framing', 'description', 'textLines', 'characters'].some((k) => !same(q[k], p[k])))
        r.shotEdits.push(p.id);
      const oldImages = new Map((q.images || []).map((im) => [im.file, im]));
      const files = new Set((p.images || []).map((im) => im.file));
      for (const im of p.images || []) {
        const was = oldImages.get(im.file);
        if (!was) r.imagesAdded++;
        else if (was.status !== im.status) r.sorted[im.status] = (r.sorted[im.status] || 0) + 1;
      }
      for (const f of oldImages.keys()) if (!files.has(f)) r.imagesRemoved++;
    }
    for (const id of oldShots.keys()) if (!newShots.has(id)) r.shotsRemoved.push(id);
  }
  for (const [id, s] of oldScenes) if (!newIds.has(id)) r.scenesRemoved.push(s);

  const oldRemarks = new Set(b.remarks || []);
  const newRemarks = new Set(a.remarks || []);
  const remarksAdded = [...newRemarks].filter((x) => !oldRemarks.has(x)).length;
  const remarksRemoved = [...oldRemarks].filter((x) => !newRemarks.has(x)).length;

  const lines = [];
  const short = [];
  // Scènes ajoutées, retirées ou modifiées : nommées par leur numéro et leur titre (et le chapitre où elles sont).
  const sceneName = (s) => `${s.id}${s.title ? ` « ${clip(String(s.title))} »` : ''}`;
  const inChapter = (s) => {
    const c = Array.isArray(s.lines) ? where(s.lines[0]) : '';
    return c ? ` (${c.startsWith('«') ? `chapitre ${c}` : c})` : '';
  };
  const scenes = (arr, verb, item) =>
    `${arr.length > 1 ? 'scènes' : 'scène'} ${list(arr.map(item), 6)} ${verb}${arr.length > 1 ? 's' : ''}`;
  const count = (arr, verb, id) => (arr.length > 1 ? `${arr.length} scènes ${verb}s` : `scène ${id(arr[0])} ${verb}`);
  if (r.scenesAdded.length) {
    short.push(count(r.scenesAdded, 'ajoutée', (s) => s.id));
    lines.push(scenes(r.scenesAdded, 'ajoutée', (s) => `${sceneName(s)}${inChapter(s)}`));
  }
  if (r.scenesRemoved.length) {
    short.push(count(r.scenesRemoved, 'retirée', (s) => s.id));
    lines.push(scenes(r.scenesRemoved, 'retirée', sceneName));
  }
  if (r.sceneEdits.length) {
    short.push(count(r.sceneEdits, 'modifiée', (e) => e.scene.id));
    lines.push(
      scenes(
        r.sceneEdits,
        'modifiée',
        (e) => `${sceneName(e.scene)} (${e.fields.map((k) => SCENE_FIELDS[k]).join(', ')})`,
      ),
    );
  }
  if (r.shotsAdded.length || r.shotsRemoved.length || r.shotEdits.length) {
    short.push('découpage');
    const ids = (arr, one, many, verb) =>
      `${arr.length > 1 ? many : one} ${list(arr, 6)} ${verb}${arr.length > 1 ? 's' : ''}`;
    if (r.shotsAdded.length) lines.push(ids(r.shotsAdded, 'plan', 'plans', 'ajouté'));
    if (r.shotsRemoved.length) lines.push(ids(r.shotsRemoved, 'plan', 'plans', 'retiré'));
    if (r.shotEdits.length) lines.push(ids(r.shotEdits, 'plan', 'plans', 'modifié'));
  }
  if (r.sceneNotes.length || r.shotNotes.length) {
    short.push('notes');
    const ids = [...r.sceneNotes, ...r.shotNotes];
    lines.push(`notes de ${list(ids, 6)}`);
  }
  if (r.prompts.length) {
    short.push('prompts');
    lines.push(`prompts de ${list(r.prompts, 6)}`);
  }
  const sortedCount = Object.values(r.sorted).reduce((x, y) => x + y, 0);
  if (sortedCount) {
    short.push('tri des images');
    const detail = Object.entries(r.sorted).map(
      ([s, n]) => `${n} ${STATUS[s] || s}${n > 1 && !/s$/.test(STATUS[s] || s) ? 's' : ''}`,
    );
    lines.push(`tri de ${plural(sortedCount, 'image')} (${detail.join(', ')})`);
  }
  if (r.imagesAdded || r.imagesRemoved) {
    short.push('images');
    const parts = [];
    if (r.imagesAdded) parts.push(`${plural(r.imagesAdded, 'image ajoutée', 'images ajoutées')}`);
    if (r.imagesRemoved) parts.push(`${plural(r.imagesRemoved, 'image retirée', 'images retirées')}`);
    lines.push(parts.join(', '));
  }
  if (remarksAdded || remarksRemoved) {
    short.push('points relevés');
    const parts = [];
    if (remarksRemoved) parts.push(plural(remarksRemoved, 'point relevé retiré', 'points relevés retirés'));
    if (remarksAdded) parts.push(plural(remarksAdded, 'point relevé ajouté', 'points relevés ajoutés'));
    lines.push(parts.join(', '));
  }
  if (!lines.length) return null;
  return { short: `storyboard (${list(short, 4)})`, lines: lines.map((l) => `Storyboard : ${l}`) };
}

function bibleName(raw, rel) {
  const m = raw && raw.match(/^---\r?\n[\s\S]*?^nom:\s*(.+)$/m);
  if (m) return m[1].trim();
  const h = raw && raw.match(/^#\s+(.+)$/m);
  return h ? h[1].trim() : path.basename(rel, '.md');
}

function describeBookJson(before, after) {
  const b = before || {};
  const a = after || {};
  const out = [];
  if (!before && after) return ['nouveau livre'];
  if (!same(b.details, a.details)) out.push('fiche du livre');
  if (!same(b.style, a.style)) out.push('style visuel');
  if (!same(b.license, a.license)) out.push('licence');
  if (['title', 'author', 'language', 'text'].some((k) => !same(b[k], a[k]))) out.push('infos du livre');
  return out;
}

// Nom court du chapitre où se trouve une ligne, d'après le texte actuel du livre.
async function chapterFinder(slug, textFile) {
  const raw = textFile ? await current(`books/${slug}/${textFile}`) : null;
  if (raw == null) return () => '';
  const chapters = splitChapters(toLines(raw));
  return (line) => {
    const c = chapters.find((x) => line >= x.headingLine && line <= x.endLine);
    return c && !c.implicit ? chapterLabel(c.title).label : '';
  };
}

/** Message de commit proposé pour les fichiers choisis : { subject, body }. */
export async function summarizeChanges(paths) {
  const books = new Map();
  for (const rel of Array.isArray(paths) ? paths : []) {
    // Seulement des fichiers à l'intérieur du dossier d'un livre : pas de « .. », pas de « \ ».
    const m = typeof rel === 'string' && rel.match(/^books\/([a-z0-9][a-z0-9_-]*)\/(.+)$/i);
    if (!m || m[2].includes('\\') || m[2].split('/').some((part) => !part || part === '.' || part === '..')) continue;
    if (!books.has(m[1])) books.set(m[1], []);
    books.get(m[1]).push(m[2]);
  }
  const subjects = [];
  const body = [];
  for (const [slug, files] of books) {
    const meta = await bookMeta(slug).catch(() => ({}));
    const textFile = meta.text && path.basename(meta.text);
    const short = [];
    const bible = { added: [], changed: [], removed: [] };
    // Le texte d'abord, puis le storyboard, la bible et le reste.
    const rank = (f) => (f === textFile ? 0 : f === 'storyboard.json' ? 1 : f.startsWith('bible/') ? 2 : 3);
    const pictures = { added: 0, removed: 0 };
    for (const file of files.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y))) {
      const rel = `books/${slug}/${file}`;
      if (file.startsWith('images/')) {
        // Fichiers d'images : comptés sans être lus (le storyboard dit déjà à quels plans ils vont).
        const [was, is] = await Promise.all([existsAtHead(rel), exists(rel)]);
        if (!was && is) pictures.added++;
        else if (was && !is) pictures.removed++;
        continue;
      }
      const [before, after] = await Promise.all([atHead(rel), current(rel)]);
      if (before === after) continue;
      if (file === textFile) {
        const d = describeText(before == null ? [] : toLines(before), after == null ? [] : toLines(after));
        if (d) {
          short.push(d.short);
          body.push(...d.lines);
        }
      } else if (file === 'storyboard.json') {
        const d = describeStoryboard(parse(before), parse(after), await chapterFinder(slug, textFile));
        if (d) {
          short.push(d.short);
          body.push(...d.lines);
        }
      } else if (file === 'book.json') {
        const d = describeBookJson(parse(before), parse(after));
        short.push(...d);
        if (d.length) body.push(`Livre : ${d.join(', ')}`);
      } else if (file === 'LICENSE.md') {
        short.push('licence');
      } else if (file.startsWith('bible/') && file.endsWith('.md')) {
        const name = bibleName(after ?? before, file);
        (before == null ? bible.added : after == null ? bible.removed : bible.changed).push(name);
      } else if (file.startsWith('decor/')) {
        short.push('décor');
        body.push(`Décor : ${after == null ? 'image retirée' : 'nouvelle image'} (${path.basename(file)})`);
      } else {
        short.push(file);
      }
    }
    // Avec le storyboard, son résumé parle déjà des images ajoutées ou retirées.
    if ((pictures.added || pictures.removed) && !files.includes('storyboard.json')) {
      short.push('images');
      const parts = [];
      if (pictures.added) parts.push(plural(pictures.added, 'fichier ajouté', 'fichiers ajoutés'));
      if (pictures.removed) parts.push(plural(pictures.removed, 'fichier supprimé', 'fichiers supprimés'));
      body.push(`Images : ${parts.join(', ')}`);
    }
    const fiches = [...bible.added, ...bible.changed, ...bible.removed];
    if (fiches.length) {
      short.push(fiches.length > 2 ? `bible (${fiches.length} fiches)` : `bible (${list(fiches)})`);
      const fiche = (arr, verb) =>
        `Bible : ${arr.length > 1 ? 'fiches' : 'fiche'} ${list(
          arr.map((n) => `« ${n} »`),
          8,
        )} ${verb}${arr.length > 1 ? 's' : ''}`;
      if (bible.added.length) body.push(fiche(bible.added, 'ajoutée'));
      if (bible.changed.length) body.push(fiche(bible.changed, 'modifiée'));
      if (bible.removed.length) body.push(fiche(bible.removed, 'retirée'));
    }
    if (short.includes('nouveau livre')) short.splice(0, short.length, 'nouveau livre');
    if (short.length) subjects.push({ title: meta.title || 'Sans titre', topics: [...new Set(short)] });
  }
  const join = () => subjects.map((b) => `${b.title} : ${b.topics.join(' · ')}`).join(' ; ');
  // Sujet trop long : les détails entre parenthèses partent, en commençant par la fin (ils restent dans le corps).
  let subject = join();
  for (let i = subjects.length - 1; i >= 0 && subject.length > 90; i--) {
    for (let j = subjects[i].topics.length - 1; j >= 0 && subject.length > 90; j--) {
      subjects[i].topics[j] = subjects[i].topics[j].replace(/ \([^()]*\)$/, '');
      subject = join();
    }
  }
  return {
    subject,
    body:
      body.length > 1 || (body.length === 1 && !subject.includes(body[0])) ? body.map((l) => `- ${l}`).join('\n') : '',
  };
}
