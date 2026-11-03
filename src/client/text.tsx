import { Fragment } from 'react';
import type { Chapter, Scene } from './types';

// Affichage du texte d'un roman, partagé par la vue Lecture et le mode lecture.
// Ces fonctions ne changent jamais le texte : elles choisissent seulement sa mise en forme.

// Met en italique les passages entre astérisques, sans toucher au texte.
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 2 && p.startsWith('*') && p.endsWith('*') ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

export type LineKind = 'empty' | 'direction' | 'dialogue' | 'text';

export function lineKind(line: string): LineKind {
  const t = line.trim();
  if (!t) return 'empty';
  if (t.startsWith('*')) return 'direction';
  if (t.startsWith('—') || t.startsWith('«')) return 'dialogue';
  return 'text';
}

export const chapterOfLine = (chapters: Chapter[], line: number) =>
  chapters.find((c) => line >= c.headingLine && line <= c.endLine) ?? chapters[0];

export const scenesIn = (scenes: Scene[], c: Chapter) => scenes.filter((s) => s.lines[0] <= c.endLine && s.lines[1] >= c.headingLine);

// « Chapitre 1 : Mission d’Amiral » → { label: « Chapitre 1 », name: « Mission d’Amiral » }.
export function splitTitle(title: string): { label: string; name: string } {
  const m = title.match(/^(.+?)\s*:\s*(.+)$/);
  return m ? { label: m[1], name: m[2] } : { label: '', name: title };
}
