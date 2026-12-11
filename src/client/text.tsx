import { Fragment } from 'react';
import type { ReactNode } from 'react';
import type { Chapter, Scene } from './types';

// Affichage du texte d'un roman, partagé par la vue Lecture et le mode lecture.
// Ces fonctions ne changent jamais le texte : elles choisissent seulement sa mise en forme.

// Met en italique les passages entre astérisques, sans toucher au texte.
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 2 && p.startsWith('*') && p.endsWith('*') ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export type Mark = { start: number; end: number; className?: string; id?: string };

// Comme Inline, avec en plus des passages surlignés (résultats de recherche, passage cité).
// Les positions des marques sont celles du texte original, astérisques comprises.
export function Marked({ text, marks }: { text: string; marks?: Mark[] }) {
  if (!marks?.length) return <Inline text={text} />;
  // Caractères en italique et astérisques de balisage (non affichées).
  const italic = new Uint8Array(text.length);
  const hidden = new Uint8Array(text.length);
  for (const m of text.matchAll(/\*[^*]+\*/g)) {
    const s = m.index!;
    const e = s + m[0].length;
    if (m[0].length <= 2) continue;
    hidden[s] = 1;
    hidden[e - 1] = 1;
    for (let i = s + 1; i < e - 1; i++) italic[i] = 1;
  }
  const markAt: (Mark | undefined)[] = new Array(text.length);
  for (const m of marks) for (let i = Math.max(0, m.start); i < Math.min(text.length, m.end); i++) markAt[i] = m;

  const parts: ReactNode[] = [];
  let i = 0;
  while (i < text.length) {
    if (hidden[i]) {
      i++;
      continue;
    }
    const it = italic[i];
    const mk = markAt[i];
    let j = i + 1;
    while (j < text.length && !hidden[j] && italic[j] === it && markAt[j] === mk) j++;
    let node: ReactNode = text.slice(i, j);
    if (mk)
      node = (
        <mark className={mk.className} id={mk.start === i || markAt[i - 1] !== mk ? mk.id : undefined}>
          {node}
        </mark>
      );
    if (it) node = <em>{node}</em>;
    parts.push(<Fragment key={i}>{node}</Fragment>);
    i = j;
  }
  return <>{parts}</>;
}

export type LineKind = 'empty' | 'direction' | 'dialogue' | 'text';

export function lineKind(line: string): LineKind {
  const t = line.trim();
  if (!t) return 'empty';
  if (t.startsWith('*')) return 'direction';
  if (t.startsWith('—') || t.startsWith('«') || t.startsWith('“')) return 'dialogue';
  return 'text';
}

export const chapterOfLine = (chapters: Chapter[], line: number) =>
  chapters.find((c) => line >= c.headingLine && line <= c.endLine) ?? chapters[0];

export const scenesIn = (scenes: Scene[], c: Chapter) =>
  scenes.filter((s) => s.lines[0] <= c.endLine && s.lines[1] >= c.headingLine);

// « Chapitre 1 : Mission d’Amiral » → { label: « Chapitre 1 », name: « Mission d’Amiral » }.
export function splitTitle(title: string): { label: string; name: string } {
  const m = title.match(/^(.+?)\s*:\s*(.+)$/);
  return m ? { label: m[1], name: m[2] } : { label: '', name: title };
}
