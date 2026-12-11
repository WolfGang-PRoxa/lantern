import type { BibleEntry } from './types';

// Remplace les jetons [STYLE], [PERSONNAGE]… par les blocs descriptifs de la bible.
export function resolvePrompt(prompt: string, bible: BibleEntry[]): string {
  return prompt.replace(/\[([A-Z0-9_]+)\]/g, (match, token: string) => {
    const entry = bible.find((e) => e.token === token);
    return entry?.promptBlock || match;
  });
}

export function unresolvedTokens(prompt: string, bible: BibleEntry[]): string[] {
  return [...prompt.matchAll(/\[([A-Z0-9_]+)\]/g)]
    .map((m) => m[1])
    .filter((t) => !bible.some((e) => e.token === t && e.promptBlock));
}

// Premier bloc de code qui suit un titre contenant `heading` (expression régulière, sans tenir compte des majuscules).
export function codeBlockAfter(markdown: string, heading: string): string {
  const re = new RegExp(`^#+[^\\n]*${heading}[^\\n]*\\n[\\s\\S]*?\`\`\`[^\\n]*\\n([\\s\\S]*?)\\n\`\`\``, 'mi');
  return markdown.match(re)?.[1].trim() ?? '';
}
