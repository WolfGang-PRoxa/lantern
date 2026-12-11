// Historique des versions (CHANGELOG.md, CHANGELOG.fr.md) : sections « ## [X.Y.Z] » d'une version, ou des versions
// installées depuis la dernière vue. Sert aux notes des releases (scripts/release-notes.mjs) et aux nouveautés
// affichées après une mise à jour (Paramètres › « Afficher les nouveautés après une mise à jour »).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './paths.mjs';

const HEADING = /^## \[([^\]]+)\]/;
const NUMBERED = /^\d+\.\d+\.\d+$/;

/** Compare deux versions X.Y.Z : négatif si a < b, 0 si égales, positif si a > b. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

/** Sections du changelog (« ## [X.Y.Z] - date », « ## [Unreleased] ») : [{ version, heading, body }], dans l'ordre. */
export function changelogSections(changelog) {
  const sections = [];
  let current = null;
  for (const line of changelog.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const match = line.match(HEADING);
      current = match ? { version: match[1], heading: line.slice(3).trim(), lines: [] } : null;
      if (current) sections.push(current);
    } else if (current) current.lines.push(line);
  }
  return sections.map(({ version, heading, lines }) => ({ version, heading, body: lines.join('\n').trim() }));
}

/** Texte de la section de `version` dans le changelog (sans son titre), ou null si elle n'existe pas. */
export function changelogSection(changelog, version) {
  return changelogSections(changelog).find((s) => s.version === version)?.body ?? null;
}

/** Sections des versions comprises entre `from` (exclue) et `to` (incluse), de la plus récente à la plus ancienne. */
export function changesBetween(changelog, from, to) {
  return changelogSections(changelog).filter(
    (s) =>
      NUMBERED.test(s.version) &&
      compareVersions(s.version, to) <= 0 &&
      (!from || compareVersions(s.version, from) > 0),
  );
}

// « [0.12.0] - 2026-12-05 » devient « Version 0.12.0 (2026-12-05) ».
function title(section) {
  const date = section.heading.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  return `Version ${section.version}${date ? ` (${date})` : ''}`;
}

/**
 * Nouveautés depuis `from` jusqu'à `to`, en Markdown, dans la langue de l'interface : CHANGELOG.fr.md en français,
 * CHANGELOG.md (anglais) sinon.
 */
export async function whatsNewSince(from, to, language = 'en', root = ROOT) {
  let changelog;
  try {
    changelog = await readFile(path.join(root, language === 'fr' ? 'CHANGELOG.fr.md' : 'CHANGELOG.md'), 'utf-8');
  } catch {
    return null;
  }
  const sections = changesBetween(changelog, from, to);
  if (!sections.length) return null;
  return sections.map((s) => `## ${title(s)}\n\n${s.body}`).join('\n\n');
}
