import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api, mediaUrl } from '../api';
import type { Book, Chapter, Scene, Storyboard } from '../types';

type Props = {
  book: Book;
  board: Storyboard;
  focusLine: number | null;
  onFocused: () => void;
  onBookChange: (b: Book) => void;
  onError: (msg: string) => void;
};

// Met en italique les passages entre astérisques, sans toucher au texte.
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 2 && p.startsWith('*') && p.endsWith('*') ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

function lineClass(line: string) {
  const t = line.trim();
  if (!t) return 'ln empty';
  if (t.startsWith('*')) return 'ln direction';
  if (t.startsWith('—') || t.startsWith('« ') || t.startsWith('«')) return 'ln dialogue';
  return 'ln';
}

const chapterOfLine = (chapters: Chapter[], line: number) =>
  chapters.find((c) => line >= c.headingLine && line <= c.endLine) ?? chapters[0];

const scenesIn = (scenes: Scene[], c: Chapter) => scenes.filter((s) => s.lines[0] <= c.endLine && s.lines[1] >= c.headingLine);

export default function Reader({ book, board, focusLine, onFocused, onBookChange, onError }: Props) {
  const [chapterIndex, setChapterIndex] = useState(() => Number(localStorage.getItem(`lantern.${book.slug}.chapter`)) || 0);
  const [activeScene, setActiveScene] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);

  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const chapterScenes = useMemo(() => (chapter ? scenesIn(board.scenes, chapter) : []), [board.scenes, chapter]);
  const highlighted = board.scenes.find((s) => s.id === activeScene);

  useEffect(() => localStorage.setItem(`lantern.${book.slug}.chapter`, String(chapterIndex)), [book.slug, chapterIndex]);

  // Aller à une ligne demandée depuis une autre vue.
  useEffect(() => {
    if (focusLine == null) return;
    const c = chapterOfLine(book.chapters, focusLine);
    if (c) setChapterIndex(c.index);
    const scene = board.scenes.find((s) => focusLine >= s.lines[0] && focusLine <= s.lines[1]);
    if (scene) setActiveScene(scene.id);
    requestAnimationFrame(() => {
      document.getElementById(`l-${focusLine}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      onFocused();
    });
  }, [focusLine, book.chapters, board.scenes, onFocused]);

  if (!chapter) return <div className="loading">Aucun chapitre reconnu dans ce texte.</div>;

  const body = book.lines.slice(chapter.startLine - 1, chapter.endLine);
  const original = body.join('\n');
  const sceneStarts = new Map(chapterScenes.map((s) => [s.lines[0], s]));

  const selectChapter = (i: number) => {
    if (editing && draft !== original && !confirm('Abandonner les modifications non enregistrées ?')) return;
    setEditing(false);
    setChapterIndex(i);
    setActiveScene(null);
    textRef.current?.scrollTo({ top: 0 });
  };

  const showScene = (s: Scene, line = s.lines[0]) => {
    setActiveScene(s.id);
    document.getElementById(`l-${line}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const save = async () => {
    setSaving(true);
    try {
      onBookChange(await api.saveChapter(book.slug, chapter.index, original, draft));
      setEditing(false);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="reader">
      <aside className="chapters">
        <h2>Chapitres</h2>
        {book.chapters.map((c) => (
          <button key={c.index} className={c.index === chapter.index ? 'chapter active' : 'chapter'} onClick={() => selectChapter(c.index)}>
            {c.title}
            <span className="count">{scenesIn(board.scenes, c).length || ''}</span>
          </button>
        ))}
      </aside>

      <main className="text-pane" ref={textRef}>
        <div className="text-header">
          <h1>{chapter.title}</h1>
          {!editing ? (
            <button className="ghost" onClick={() => { setDraft(original); setEditing(true); }}>
              Modifier le texte
            </button>
          ) : (
            <div className="edit-actions">
              <button className="ghost" onClick={() => setEditing(false)} disabled={saving}>Annuler</button>
              <button className="primary" onClick={save} disabled={saving || draft === original}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          )}
        </div>

        {editing ? (
          <>
            <p className="hint">Tu modifies ton roman. *Texte entre astérisques* = italique. Les numéros de ligne du storyboard peuvent se décaler si tu ajoutes ou retires des lignes.</p>
            <textarea className="editor" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck lang="fr" />
          </>
        ) : (
          <div className="text">
            {body.map((line, i) => {
              const n = chapter.startLine + i;
              const scene = sceneStarts.get(n);
              const inScene = highlighted && n >= highlighted.lines[0] && n <= highlighted.lines[1];
              return (
                <Fragment key={n}>
                  {scene && (
                    <button className="scene-marker" onClick={() => showScene(scene)}>
                      {scene.id} · {scene.title}
                    </button>
                  )}
                  <div id={`l-${n}`} className={lineClass(line) + (inScene ? ' in-scene' : '')}>
                    <span className="gutter">{n}</span>
                    <span className="content"><Inline text={line} /></span>
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </main>

      <aside className="scenes-pane">
        <h2>Scènes du chapitre</h2>
        {chapterScenes.length === 0 && <p className="hint">Pas encore de découpage pour ce chapitre.</p>}
        {chapterScenes.map((s) => (
          <section key={s.id} className={s.id === activeScene ? 'scene-card active' : 'scene-card'}>
            <button className="scene-head" onClick={() => showScene(s)}>
              <span className="scene-id">{s.id}</span> {s.title}
              <span className="meta">{s.place} · {s.moment}</span>
            </button>
            {s.id === activeScene && (
              <ol className="shot-list">
                {s.shots.map((p) => {
                  const fav = p.images.find((im) => im.status === 'favorite') ?? p.images.find((im) => im.status === 'gardee');
                  return (
                    <li key={p.id} onClick={() => p.textLines && showScene(s, p.textLines[0])}>
                      {fav ? (
                        <img src={mediaUrl(book.slug, fav.file)} alt="" />
                      ) : (
                        <div className="thumb-empty">{p.number}</div>
                      )}
                      <div>
                        <strong>Plan {p.number}</strong> <span className="meta">{p.framing}</span>
                        <p>{p.description}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        ))}
      </aside>
    </div>
  );
}
