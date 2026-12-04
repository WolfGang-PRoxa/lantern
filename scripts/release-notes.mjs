// Notes d'une release : la section « ## [X.Y.Z] » de CHANGELOG.md, suivie des consignes d'installation.
// Utilisé par .github/workflows/release.yml : node scripts/release-notes.mjs <version> <fichier de sortie>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { changelogSection } from '../src/server/changelog.mjs';

export { changelogSection };

export function releaseNotes(changelog, version) {
  const section = changelogSection(changelog, version);
  if (!section) return null;
  return `${section}

## Installation (Windows)

Download \`Lantern-Setup-${version}.exe\` below and run it: Lantern installs for the current user, without administrator rights. An installed Lantern downloads new versions in the background and installs them when it closes (Settings › Updates).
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
