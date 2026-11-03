// Lecture et écriture des livres stockés dans books/<slug>/.
// Règle : Lantern ne modifie jamais le texte d'un roman de lui-même.
// Le texte n'est réécrit que lorsque l'auteur enregistre une modification dans l'éditeur.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LICENSES, findLicense, licenseText } from './licenses.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const BOOKS_DIR = path.join(ROOT, 'books');

const SAFE_ID = /^[a-z0-9][a-z0-9_-]*$/i;

export function assertSafeId(id) {
  if (typeof id !== 'string' || !SAFE_ID.test(id)) {
    const err = new Error(`Identifiant invalide : ${id}`);
    err.status = 400;
    throw err;
  }
  return id;
}

export function bookDir(slug) {
  return path.join(BOOKS_DIR, assertSafeId(slug));
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf-8'));
}

async function writeJson(file, data) {
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

export async function listBooks() {
  const entries = await fs.readdir(BOOKS_DIR, { withFileTypes: true });
  const books = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID.test(entry.name)) continue;
    try {
      const meta = await readJson(path.join(BOOKS_DIR, entry.name, 'book.json'));
      books.push({ slug: entry.name, title: meta.title, author: meta.author, license: describeLicense(meta.license) });
    } catch {
      // Dossier sans book.json : ignoré.
    }
  }
  return books;
}

// Titres reconnus comme débuts de chapitre.
const HEADING = /^\s*(Exposition|Prologue|[ÉE]pilogue|Chap(?:itre)?\.?\s*\d+)\b/i;

export function splitChapters(lines) {
  const chapters = [];
  lines.forEach((line, i) => {
    if (HEADING.test(line)) chapters.push({ title: line.trim().replace(/\s*:\s*$/, ''), headingLine: i + 1 });
  });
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
    licenseFileText = await fs.readFile(path.join(bookDir(slug), path.basename(meta.license.file)), 'utf-8').catch(() => '');
  }
  return { slug, ...meta, style: cleanStyle(meta.style), license: describeLicense(meta.license), licenseText: licenseFileText, lines, chapters: splitChapters(lines) };
}

export const listLicenses = () => LICENSES;

// Associe une licence à un livre : enregistrée dans book.json et rédigée dans LICENSE.md.
export async function saveLicense(slug, { id, holder, year }) {
  const dir = bookDir(slug);
  const metaFile = path.join(dir, 'book.json');
  const meta = await readJson(metaFile);
  const y = String(year || new Date().getFullYear()).trim();
  if (!/^\d{4}(-\d{4})?$/.test(y)) {
    const err = new Error('Année invalide (ex. 2026 ou 2025-2026)');
    err.status = 400;
    throw err;
  }
  const text = licenseText({ id, holder, year: y }, meta.title);
  await fs.writeFile(path.join(dir, 'LICENSE.md'), text, 'utf-8');
  meta.license = { id, holder: holder.trim(), year: y, file: 'LICENSE.md' };
  await writeJson(metaFile, meta);
  return getBook(slug);
}

// Remplace le corps d'un chapitre par le texte saisi par l'auteur.
// `original` doit correspondre au texte actuel, sinon on refuse (le fichier a changé ailleurs).
export async function saveChapter(slug, index, { original, text }) {
  const t = await readText(slug);
  const chapter = splitChapters(t.lines)[index];
  if (!chapter) {
    const err = new Error('Chapitre introuvable');
    err.status = 404;
    throw err;
  }
  const current = t.lines.slice(chapter.startLine - 1, chapter.endLine).join('\n');
  if (current !== original) {
    const err = new Error('Le texte a changé depuis son ouverture. Recharge la page avant de modifier.');
    err.status = 409;
    throw err;
  }
  const next = [
    ...t.lines.slice(0, chapter.startLine - 1),
    ...text.replace(/\r\n/g, '\n').split('\n'),
    ...t.lines.slice(chapter.endLine),
  ];
  await fs.writeFile(t.file, next.join(t.eol) + (t.endsWithEol ? t.eol : ''), 'utf-8');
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
  const m = body.match(/^#+[^\n]*Bloc à coller[^\n]*\n[\s\S]*?```[^\n]*\n([\s\S]*?)\n```/m);
  return m ? m[1].trim() : '';
}

async function walkMarkdown(dir) {
  const out = [];
  let entries = [];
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
  entries.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9) || a.name.localeCompare(b.name, 'fr'));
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
  if (!data || !Array.isArray(data.scenes)) {
    const err = new Error('Storyboard invalide');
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
    const err = new Error('Format non pris en charge (PNG, JPEG, WebP ou GIF)');
    err.status = 415;
    throw err;
  }
  const board = await getStoryboard(slug);
  const shot = board.scenes.flatMap((s) => s.shots).find((s) => s.id === shotId);
  if (!shot) {
    const err = new Error('Plan introuvable');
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
  for (const key of COLOR_KEYS) if (typeof src[key] === 'string' && COLOR.test(src[key])) out[key] = src[key].toLowerCase();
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

// Image de décor : enregistrée dans books/<livre>/decor/ (envoyée avec le livre par Commit et push).
export async function saveDecorImage(slug, { buffer, contentType, filename }) {
  const ext = IMAGE_EXT[contentType];
  if (!ext) {
    const err = new Error('Format non pris en charge (PNG, JPEG, WebP ou GIF)');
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
