// Lecture et écriture des livres stockés dans books/<slug>/.
// Règle : Lantern ne modifie jamais le texte d'un roman de lui-même.
// Le texte n'est réécrit que lorsque l'auteur enregistre une modification dans l'éditeur.
import fs from 'node:fs/promises';
import path from 'node:path';
import { licenses, findLicense, licenseText } from './licenses.mjs';
import i18n from './i18n.cjs';

const { t } = i18n;
import { ROOT, dataRoot } from './paths.mjs';

export { ROOT };
// Dossier des livres : dans la copie synchronisée avec GitHub quand elle existe (voir paths.mjs).
const booksDir = () => path.join(dataRoot(), 'books');

const SAFE_ID = /^[a-z0-9][a-z0-9_-]*$/i;

export function assertSafeId(id) {
  if (typeof id !== 'string' || !SAFE_ID.test(id)) {
    const err = new Error(t('server.invalidId', { id }));
    err.status = 400;
    throw err;
  }
  return id;
}

export function bookDir(slug) {
  return path.join(booksDir(), assertSafeId(slug));
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf-8'));
}

async function writeJson(file, data) {
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

export async function listBooks() {
  const entries = await fs.readdir(booksDir(), { withFileTypes: true });
  const books = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID.test(entry.name)) continue;
    try {
      const meta = await readJson(path.join(booksDir(), entry.name, 'book.json'));
      books.push({
        slug: entry.name,
        ...titleOf(meta),
        author: meta.author || '',
        license: describeLicense(meta.license),
      });
    } catch {
      // Dossier sans book.json : ignoré.
    }
  }
  return books.sort((a, b) => a.title.localeCompare(b.title, i18n.locale()));
}

// Titre affiché : un livre commencé sans titre s'appelle « Sans titre » en attendant.
const titleOf = (meta) => (meta.title?.trim() ? { title: meta.title } : { title: t('book.untitled'), untitled: true });

// Titres reconnus comme débuts de chapitre : « Prologue », « Chapitre 3 : … »… ou n'importe quel titre écrit sur une
// ligne qui commence par « # » (un titre choisi librement en renommant un chapitre, par exemple « # Le départ »).
const HEADING = /^\s*(Exposition|Prologue|[ÉE]pilogue|Chap(?:itre|ter)?\.?\s*\d+)\b/i;
const FREE_HEADING = /^#[ \t]+(\S.*)$/;

const cleanHeading = (title) => title.trim().replace(/\s*:\s*$/, '');

/** Titre du chapitre que commence cette ligne, ou null si ce n'est pas un titre de chapitre. */
export function headingTitle(line) {
  const free = line.match(FREE_HEADING);
  if (free) return cleanHeading(free[1]) || null;
  return HEADING.test(line) ? cleanHeading(line) : null;
}

/** Ligne de titre écrite pour un titre de chapitre : telle quelle si Lantern la reconnaît déjà, sinon après « # ». */
export const headingFor = (title) => (HEADING.test(title) && headingTitle(title) === title ? title : `# ${title}`);

export function splitChapters(lines) {
  const chapters = [];
  lines.forEach((line, i) => {
    const title = headingTitle(line);
    if (title) chapters.push({ title, headingLine: i + 1 });
  });
  // Texte sans titre de chapitre (livre importé ou tout juste commencé) : tout le texte forme un seul bloc modifiable.
  if (!chapters.length)
    return [
      {
        index: 0,
        title: t('chapter.implicit'),
        headingLine: 0,
        startLine: 1,
        endLine: Math.max(1, lines.length),
        implicit: true,
      },
    ];
  return chapters.map((c, i) => ({
    index: i,
    title: c.title,
    headingLine: c.headingLine,
    // Corps du chapitre : de la ligne après le titre jusqu'à la ligne avant le titre suivant.
    startLine: c.headingLine + 1,
    endLine: i + 1 < chapters.length ? chapters[i + 1].headingLine - 1 : lines.length,
  }));
}

async function readText(slug) {
  const dir = bookDir(slug);
  const meta = await readJson(path.join(dir, 'book.json'));
  const file = path.join(dir, path.basename(meta.text));
  const raw = await fs.readFile(file, 'utf-8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const endsWithEol = raw.endsWith(eol);
  const body = endsWithEol ? raw.slice(0, -eol.length) : raw;
  return { meta, file, eol, endsWithEol, lines: body.split(eol) };
}

function describeLicense(license) {
  const lic = license && findLicense(license.id);
  return lic ? { ...license, name: lic.name, short: lic.short, url: lic.url, summary: lic.summary } : null;
}

export async function getBook(slug) {
  const { meta, lines } = await readText(slug);
  let licenseFileText = '';
  if (meta.license?.file) {
    licenseFileText = await fs
      .readFile(path.join(bookDir(slug), path.basename(meta.license.file)), 'utf-8')
      .catch(() => '');
  }
  return {
    slug,
    ...meta,
    ...titleOf(meta),
    author: meta.author || '',
    // Langue du texte du livre (vérification orthographique, titres des nouveaux chapitres, LICENSE.md).
    language: meta.language || 'fr',
    details: cleanDetails(meta.details),
    style: cleanStyle(meta.style),
    license: describeLicense(meta.license),
    licenseText: licenseFileText,
    lines,
    chapters: splitChapters(lines),
  };
}

// ----- Nouveau livre et fiche du livre -----
// Aucun champ n'est obligatoire : la fiche se complète quand l'inspiration vient.

export const DETAIL_KEYS = ['genre', 'pitch', 'synopsis', 'univers', 'personnages', 'themes', 'ton', 'public', 'notes'];

export function cleanDetails(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const key of DETAIL_KEYS) {
    if (typeof src[key] === 'string' && src[key].trim())
      out[key] = src[key].replace(/\r\n/g, '\n').replace(/\s+$/, '').slice(0, 20_000);
  }
  return out;
}

const cleanLine = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function slugify(title) {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return base || 'livre-sans-titre';
}

async function freeSlug(title) {
  const base = slugify(title);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    try {
      await fs.access(path.join(booksDir(), slug));
    } catch {
      return slug;
    }
  }
}

/**
 * Crée un livre dans books/<slug>/ : book.json (titre, auteur, fiche) et le fichier texte.
 * `text` : texte importé tel quel ; sans texte, le livre commence par un premier chapitre vide.
 * Le dossier garde son nom même si le titre change ensuite.
 */
export async function createBook({ title, author, details, text, language } = {}) {
  const cleanTitle = cleanLine(title);
  const slug = await freeSlug(cleanTitle);
  const dir = path.join(booksDir(), slug);
  await fs.mkdir(dir, { recursive: true });
  const lang = cleanLine(language, 10) || i18n.language();
  const body = typeof text === 'string' && text.trim() ? text.replace(/\r\n?/g, '\n') : `${chapterWord(lang)} 1\n\n`;
  const meta = { title: cleanTitle, author: cleanLine(author), language: lang, text: `${slug}.txt` };
  const d = cleanDetails(details);
  if (Object.keys(d).length) meta.details = d;
  await fs.writeFile(path.join(dir, meta.text), body.endsWith('\n') ? body : body + '\n', 'utf-8');
  await writeJson(path.join(dir, 'book.json'), meta);
  return getBook(slug);
}

/** Enregistre la fiche du livre (titre, auteur et champs libres). */
export async function saveDetails(slug, { title, author, details } = {}) {
  const metaFile = path.join(bookDir(slug), 'book.json');
  const meta = await readJson(metaFile);
  if (title !== undefined) meta.title = cleanLine(title);
  if (author !== undefined) meta.author = cleanLine(author);
  if (details !== undefined) {
    const d = cleanDetails(details);
    if (Object.keys(d).length) meta.details = d;
    else delete meta.details;
  }
  await writeJson(metaFile, meta);
  return getBook(slug);
}

// Mot des titres de chapitre ajoutés par Lantern, dans la langue du livre : « Chapitre 3 » ou « Chapter 3 ».
// Les deux sont reconnus quelle que soit la langue (HEADING).
const chapterWord = (lang) => (/^en\b/i.test(lang || '') ? 'Chapter' : 'Chapitre');

/**
 * Ajoute un chapitre vide « Chapitre N » (« Chapter N » pour un livre en anglais) à la fin du texte.
 * Si le texte n'a encore aucun titre de chapitre, ce qui est déjà écrit devient le chapitre 1.
 */
export async function addChapter(slug) {
  const doc = await readText(slug);
  const chapters = splitChapters(doc.lines);
  const lines = [...doc.lines];
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  // Numéro suivant : après le plus grand « Chapitre N », et après le nombre de chapitres hors prologue et
  // épilogue (des chapitres renommés librement n'ont plus de numéro).
  const numbers = chapters.map((c) => Number(c.title.match(/^chap(?:itre|ter)?\.?\s*(\d+)/i)?.[1] || 0));
  const counted = chapters.filter((c) => !c.implicit && !/^(Exposition|Prologue|[ÉE]pilogue)\b/i.test(c.title)).length;
  let n = Math.max(0, counted, ...numbers) + 1;
  if (chapters[0].implicit) {
    if (lines.length) {
      lines.unshift(`${chapterWord(doc.meta.language)} 1`, '');
      n = 2;
    } else n = 1;
  }
  if (lines.length) lines.push('');
  lines.push(`${chapterWord(doc.meta.language)} ${n}`, '');
  await fs.writeFile(doc.file, lines.join(doc.eol) + doc.eol, 'utf-8');
  return getBook(slug);
}

export const listLicenses = () => licenses();

// Associe une licence à un livre : enregistrée dans book.json et rédigée dans LICENSE.md.
export async function saveLicense(slug, { id, holder, year }) {
  const dir = bookDir(slug);
  const metaFile = path.join(dir, 'book.json');
  const meta = await readJson(metaFile);
  const y = String(year || new Date().getFullYear()).trim();
  if (!/^\d{4}(-\d{4})?$/.test(y)) {
    const err = new Error(t('server.invalidYear'));
    err.status = 400;
    throw err;
  }
  const text = licenseText({ id, holder, year: y }, meta.title, meta.language || 'fr');
  await fs.writeFile(path.join(dir, 'LICENSE.md'), text, 'utf-8');
  meta.license = { id, holder: String(holder).trim(), year: y, file: 'LICENSE.md' };
  await writeJson(metaFile, meta);
  return getBook(slug);
}

// Renomme un chapitre : seule sa ligne de titre change, le corps du chapitre et le nombre de lignes restent les mêmes
// (les numéros de ligne du storyboard ne bougent donc pas). `original` doit être le titre actuel.
export async function renameChapter(slug, index, { original, title } = {}) {
  const doc = await readText(slug);
  const chapter = splitChapters(doc.lines)[index];
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (!chapter) throw fail(404, t('server.chapterNotFound'));
  if (chapter.implicit) throw fail(400, t('server.rename.noChapter'));
  if (typeof title !== 'string') throw fail(400, t('server.rename.missing'));
  if (chapter.title !== original) throw fail(409, t('server.rename.changed'));
  const wanted = cleanHeading(
    title
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/^\s*#+\s*/, '')
      .replace(/\s{2,}/g, ' '),
  );
  if (!wanted) throw fail(400, t('server.rename.empty'));
  if (wanted.length > 200) throw fail(400, t('server.rename.tooLong'));
  if (wanted === chapter.title) return getBook(slug);
  const lines = [...doc.lines];
  lines[chapter.headingLine - 1] = headingFor(wanted);
  await fs.writeFile(doc.file, lines.join(doc.eol) + (doc.endsWithEol ? doc.eol : ''), 'utf-8');
  return getBook(slug);
}

// Remplace le corps d'un chapitre par le texte saisi par l'auteur.
// `original` doit correspondre au texte actuel, sinon on refuse (le fichier a changé ailleurs).
export async function saveChapter(slug, index, { original, text }) {
  const doc = await readText(slug);
  const chapter = splitChapters(doc.lines)[index];
  if (!chapter) {
    const err = new Error(t('server.chapterNotFound'));
    err.status = 404;
    throw err;
  }
  const current = doc.lines.slice(chapter.startLine - 1, chapter.endLine).join('\n');
  if (current !== original) {
    const err = new Error(t('server.textChanged'));
    err.status = 409;
    throw err;
  }
  const next = [
    ...doc.lines.slice(0, chapter.startLine - 1),
    ...text.replace(/\r\n/g, '\n').split('\n'),
    ...doc.lines.slice(chapter.endLine),
  ];
  await fs.writeFile(doc.file, next.join(doc.eol) + (doc.endsWithEol ? doc.eol : ''), 'utf-8');
  return getBook(slug);
}

function parseFrontMatter(src) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { data: {}, body: src };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) data[kv[1]] = kv[2].trim();
  }
  return { data, body: src.slice(m[0].length) };
}

// Le bloc descriptif à injecter dans les prompts : premier bloc de code après un titre « Bloc à coller ».
function extractPromptBlock(body) {
  const m = body.match(/^#+[^\n]*(?:Bloc à coller|Block to paste)[^\n]*\n[\s\S]*?```[^\n]*\n([\s\S]*?)\n```/m);
  return m ? m[1].trim() : '';
}

async function walkMarkdown(dir) {
  const out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkMarkdown(p)));
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

export async function getBible(slug) {
  const dir = path.join(bookDir(slug), 'bible');
  const files = await walkMarkdown(dir);
  const entries = [];
  for (const file of files) {
    const src = await fs.readFile(file, 'utf-8');
    const { data, body } = parseFrontMatter(src);
    entries.push({
      id: data.id || path.basename(file, '.md'),
      type: data.type || 'autre',
      name: data.nom || path.basename(file, '.md'),
      token: data.jeton || '',
      file: path.relative(bookDir(slug), file).split(path.sep).join('/'),
      markdown: body,
      promptBlock: extractPromptBlock(body),
    });
  }
  const order = { style: 0, personnage: 1, creature: 2, lieu: 3, objet: 4 };
  entries.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9) || a.name.localeCompare(b.name, i18n.locale()));
  return entries;
}

const storyboardFile = (slug) => path.join(bookDir(slug), 'storyboard.json');

export async function getStoryboard(slug) {
  try {
    return await readJson(storyboardFile(slug));
  } catch (e) {
    if (e.code === 'ENOENT') return { version: 1, scenes: [], remarks: [] };
    throw e;
  }
}

export async function saveStoryboard(slug, data) {
  const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const valid =
    isObject(data) &&
    Array.isArray(data.scenes) &&
    data.scenes.every(
      (sc) => isObject(sc) && (sc.shots === undefined || (Array.isArray(sc.shots) && sc.shots.every(isObject))),
    ) &&
    (data.remarks === undefined || Array.isArray(data.remarks));
  if (!valid) {
    const err = new Error(t('server.invalidStoryboard'));
    err.status = 400;
    throw err;
  }
  await writeJson(storyboardFile(slug), data);
  return data;
}

export const imagesDir = (slug) => path.join(bookDir(slug), 'images');

const IMAGE_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

// Ajoute une image à un plan et l'enregistre dans le storyboard.
export async function addShotImage(slug, shotId, { buffer, contentType, filename }) {
  assertSafeId(shotId);
  const ext = IMAGE_EXT[contentType];
  if (!ext) {
    const err = new Error(t('server.imageFormat'));
    err.status = 415;
    throw err;
  }
  const board = await getStoryboard(slug);
  const shot = board.scenes.flatMap((s) => s.shots || []).find((s) => s.id === shotId);
  if (!shot) {
    const err = new Error(t('server.shotNotFound'));
    err.status = 404;
    throw err;
  }
  const dir = path.join(imagesDir(slug), shotId);
  await fs.mkdir(dir, { recursive: true });
  const base = path
    .basename(filename || 'image', path.extname(filename || ''))
    .replace(/[^a-z0-9_-]+/gi, '-')
    .slice(0, 40);
  const name = `${Date.now()}-${base || 'image'}${ext}`;
  await fs.writeFile(path.join(dir, name), buffer);
  shot.images = shot.images || [];
  shot.images.push({ file: `${shotId}/${name}`, status: 'a-trier', addedAt: new Date().toISOString() });
  await saveStoryboard(slug, board);
  return board;
}

// Chemin d'une image dans le dossier images/ du livre : « <plan>/<fichier> », sans sous-dossier ni « .. ».
export const IMAGE_FILE = /^[A-Za-z0-9_-]+\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

// Supprime vraiment une image d'un plan : elle sort du storyboard et son fichier est effacé du dossier du livre.
// (Rejeter une image, au contraire, la garde et la masque seulement.) Elle disparaît ensuite des autres
// PC synchronisés ; avec le service de Lantern, elle reste 30 jours dans sa corbeille.
export async function deleteShotImage(slug, shotId, file) {
  assertSafeId(shotId);
  if (typeof file !== 'string' || !IMAGE_FILE.test(file) || !file.startsWith(`${shotId}/`)) {
    const err = new Error(t('server.invalidImage'));
    err.status = 400;
    throw err;
  }
  const board = await getStoryboard(slug);
  const shot = board.scenes.flatMap((s) => s.shots || []).find((s) => s.id === shotId);
  if (!shot) {
    const err = new Error(t('server.shotNotFound'));
    err.status = 404;
    throw err;
  }
  const before = (shot.images || []).length;
  shot.images = (shot.images || []).filter((im) => im.file !== file);
  if (shot.images.length !== before) await saveStoryboard(slug, board);
  const dir = path.join(imagesDir(slug), shotId);
  await fs.rm(path.join(imagesDir(slug), ...file.split('/')), { force: true });
  // Dossier du plan vide : il part aussi.
  await fs.rmdir(dir).catch(() => {});
  return board;
}

// ----- Style visuel d'un livre -----
// Décor et couleurs des éléments autour du texte (fond, page, titres, repères, ornements…), enregistrés
// dans book.json sous « style ». Le texte du roman n'est jamais touché.

const COLOR = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = ['background', 'page', 'text', 'titles', 'accent', 'marks'];
const STYLE_CHOICES = {
  decor: ['aucun', 'vignette', 'brume', 'grain', 'rayures', 'image'],
  frame: ['aucun', 'filet', 'double', 'coins'],
  titleFont: ['texte', 'classique', 'capitales', 'moderne'],
  ornament: ['❦', '❧', '✦', '⁂', '◆', '☾', 'aucun'],
};
const DECOR_FILE = /^decor\/[a-z0-9][a-z0-9_.-]*$/i;

// Ne garde que les réglages connus et valides ; un réglage absent suit le thème de lecture.
export function cleanStyle(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const key of COLOR_KEYS)
    if (typeof src[key] === 'string' && COLOR.test(src[key])) out[key] = src[key].toLowerCase();
  for (const [key, values] of Object.entries(STYLE_CHOICES)) if (values.includes(src[key])) out[key] = src[key];
  if (typeof src.image === 'string' && DECOR_FILE.test(src.image)) out.image = src.image;
  if (Number.isFinite(src.imageDim)) out.imageDim = Math.min(85, Math.max(0, Math.round(src.imageDim)));
  if (typeof src.imageBlur === 'boolean') out.imageBlur = src.imageBlur;
  if (typeof src.dropCap === 'boolean') out.dropCap = src.dropCap;
  return out;
}

async function removeDecor(slug, file) {
  if (!file || !DECOR_FILE.test(file)) return;
  await fs.unlink(path.join(bookDir(slug), file)).catch(() => {});
}

export async function saveStyle(slug, input) {
  const metaFile = path.join(bookDir(slug), 'book.json');
  const meta = await readJson(metaFile);
  const style = cleanStyle(input);
  const previous = meta.style?.image;
  if (Object.keys(style).length) meta.style = style;
  else delete meta.style;
  await writeJson(metaFile, meta);
  // L'image de décor remplacée ou retirée n'a plus de raison d'être dans le dossier du livre.
  if (previous && previous !== style.image) await removeDecor(slug, previous);
  return { style };
}

// Image de décor : enregistrée dans books/<livre>/decor/ (synchronisée avec le livre).
export async function saveDecorImage(slug, { buffer, contentType, filename }) {
  const ext = IMAGE_EXT[contentType];
  if (!ext) {
    const err = new Error(t('server.imageFormat'));
    err.status = 415;
    throw err;
  }
  const dir = path.join(bookDir(slug), 'decor');
  await fs.mkdir(dir, { recursive: true });
  const base = path
    .basename(filename || 'decor', path.extname(filename || ''))
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+/, '')
    .slice(0, 40);
  const name = `${Date.now()}-${base || 'decor'}${ext}`;
  await fs.writeFile(path.join(dir, name), buffer);
  const meta = await readJson(path.join(bookDir(slug), 'book.json'));
  return saveStyle(slug, { ...(meta.style || {}), image: `decor/${name}`, decor: 'image' });
}
