// Relecture : le texte de référence de chaque livre, pour marquer dans Édition les lignes ajoutées, modifiées ou
// retirées depuis. « Marquer comme relu » remplace la référence par le texte actuel.
// Fichiers : <dossier des livres>/.lantern/relecture/<livre>/<fichier du texte>, propres à ce PC (jamais synchronisés).
// Jusqu'à la version 0.10, la référence était le dernier commit Git ; la reprise d'une copie Git l'y prend une fois
// (seedReferencesFromGit).
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { bookDir, splitChapters } from './library.mjs';
import { dataRoot } from './paths.mjs';

const toLines = (raw) => {
  const text = raw.replace(/\r\n/g, '\n');
  return (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n');
};

const chaptersOf = (lines) =>
  splitChapters(lines).map((c) => ({ title: c.title, lines: lines.slice(c.startLine - 1, c.endLine) }));

async function textFileOf(dir) {
  try {
    const meta = JSON.parse(await fs.readFile(path.join(dir, 'book.json'), 'utf-8'));
    return typeof meta.text === 'string' && meta.text ? path.basename(meta.text) : null;
  } catch {
    return null;
  }
}

const referenceFile = (root, slug, textFile) => path.join(root, '.lantern', 'relecture', slug, textFile);

async function writeReference(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf-8');
}

/** Texte de référence de chaque chapitre : { available, chapters: [{ title, lines }] }. */
export async function referenceChapters(slug) {
  const dir = bookDir(slug);
  const textFile = await textFileOf(dir);
  if (!textFile) return { available: false, chapters: [] };
  const file = referenceFile(dataRoot(), slug, textFile);
  let raw = await fs.readFile(file, 'utf-8').catch(() => null);
  if (raw == null) {
    // Pas encore de référence (livre nouveau sur ce PC) : le texte actuel, sans aucun repère.
    raw = await fs.readFile(path.join(dir, textFile), 'utf-8').catch(() => '');
    await writeReference(file, raw).catch(() => {});
  }
  return { available: true, chapters: chaptersOf(toLines(raw)) };
}

/** « Marquer comme relu » : le texte actuel devient la référence. */
export async function markReviewed(slug) {
  const dir = bookDir(slug);
  const textFile = await textFileOf(dir);
  if (!textFile) return { available: false, chapters: [] };
  await writeReference(
    referenceFile(dataRoot(), slug, textFile),
    await fs.readFile(path.join(dir, textFile), 'utf-8').catch(() => ''),
  );
  return referenceChapters(slug);
}

function gitShow(cwd, spec) {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['show', spec],
      { cwd, windowsHide: true, maxBuffer: 50 * 1024 * 1024, timeout: 60_000, env: { ...process.env, LC_ALL: 'C' } },
      (err, out) => resolve(err ? null : out),
    ).stdin?.end();
  });
}

/** Reprise d'une copie Git (0.10 et avant) : le texte de chaque livre au dernier commit devient sa référence. */
export async function seedReferencesFromGit(root) {
  const books = await fs.readdir(path.join(root, 'books'), { withFileTypes: true }).catch(() => []);
  for (const e of books) {
    if (!e.isDirectory()) continue;
    const textFile = await textFileOf(path.join(root, 'books', e.name));
    if (!textFile) continue;
    const raw = await gitShow(root, `HEAD:books/${e.name}/${textFile}`);
    if (raw != null) await writeReference(referenceFile(root, e.name, textFile), raw);
  }
}
