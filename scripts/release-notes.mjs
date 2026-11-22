// Notes d'une release : la section « ## [X.Y.Z] » de CHANGELOG.md, suivie des consignes d'installation.
// Utilisé par .github/workflows/release.yml : node scripts/release-notes.mjs <version> <fichier de sortie>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Texte de la section de `version` dans le changelog (sans son titre), ou null si elle n'existe pas. */
export function changelogSection(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const heading = `## [${version}]`;
  const start = lines.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  if (start < 0) return null;
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

export function releaseNotes(changelog, version) {
  const section = changelogSection(changelog, version);
  if (!section) return null;
  return `${section}

## Installation (Windows)

Download \`Lantern-Setup-${version}.exe\` below and run it, then click **Authorize** when the GitHub page opens in the browser. An existing installation moves to this version on its own at the next launch.
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, output] = process.argv.slice(2);
  if (!version || !output) {
    console.error('Usage : node scripts/release-notes.mjs <version> <fichier de sortie>');
    process.exit(1);
  }
  const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const notes = releaseNotes(changelog, version);
  if (!notes) {
    console.error(`Aucune section « ## [${version}] » dans CHANGELOG.md`);
    process.exit(2);
  }
  writeFileSync(output, notes);
}
