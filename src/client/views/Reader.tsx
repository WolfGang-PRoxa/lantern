import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, mediaUrl } from '../api';
import type { Book, Scene, Storyboard } from '../types';
import { Marked, chapterOfLine, lineKind, scenesIn } from '../text';
import type { Mark } from '../text';
import { findAll, foldWithMap, locate } from '../search';
import type { Match } from '../search';
import SearchBar from './SearchBar';

export type Focus = { line: number; text?: string };

type Props = {
  book: Book;
  board: Storyboard;
  focus: Focus | null;
  onFocused: () => void;
  onBookChange: (b: Book) => void;
  onError: (msg: string) => void;
};

function lineClass(line: string) {
  const kind = lineKind(line);
  return kind === 'text' ? 'ln' : `ln ${kind}`;
}

export default function Reader({ book, board, focus, onFocused, onBookChange, onError }: Props) {
  const [chapterIndex, setChapterIndex] = useState(() => Number(localStorage.getItem(`lantern.${book.slug}.chapter`)) || 0);
  const [activeScene, setActiveScene] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [pin, setPin] = useState<Match | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const [focusKey, setFocusKey] = useState(0);
  const textRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const chapterScenes = useMemo(() => (chapter ? scenesIn(board.scenes, chapter) : []), [board.scenes, chapter]);
  const highlighted = board.scenes.find((s) => s.id === activeScene);

  useEffect(() => localStorage.setItem(`lantern.${book.slug}.chapter`, String(chapterIndex)), [book.slug, chapterIndex]);

  // Aller à une ligne (et surligner un passage) demandée depuis une autre vue.
  useEffect(() => {
    if (focus == null) return;
    const hit = focus.text ? locate(book.lines, focus.line, focus.text) : null;
    const line = hit?.line ?? focus.line;
    const c = chapterOfLine(book.chapters, line);
    if (c) setChapterIndex(c.index);
    setEditing(false);
    setPin(hit);
    const scene = board.scenes.find((s) => line >= s.lines[0] && line <= s.lines[1]);
    setActiveScene(scene ? scene.id : null);
    requestAnimationFrame(() => {
      (document.getElementById('pin-mark') ?? document.getElementById(`l-${line}`))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      onFocused();
    });
  }, [focus, book.lines, book.chapters, board.scenes, onFocused]);

  // ----- Recherche (Ctrl+F) : tout le livre en lecture, le chapitre en cours en modification -----

  const folded = useMemo(() => book.lines.map(foldWithMap), [book.lines]);
  const draftFolded = useMemo(() => (editing ? draft.split('\n').map(foldWithMap) : []), [editing, draft]);
  const matches = useMemo(
    () => (!searching || !query.trim() ? [] : editing ? findAll(draftFolded, query) : findAll(folded, query)),
    [searching, query, editing, draftFolded, folded],
  );
  const active = matches.length ? matches[Math.min(current, matches.length - 1)] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearching(true);
        setPin(null);
        setFocusKey((k) => k + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Nouvelle recherche : premier résultat à partir du chapitre affiché.
  const changeQuery = (q: string) => {
    setQuery(q);
    if (editing || !chapter) return setCurrent(0);
    const list = findAll(folded, q);
    const i = list.findIndex((m) => m.line >= chapter.headingLine);
    setCurrent(i < 0 ? 0 : i);
  };

  const move = (delta: 1 | -1) => setCurrent((c) => (matches.length ? (Math.min(c, matches.length - 1) + delta + matches.length) % matches.length : 0));

  // Le résultat courant : ouvrir son chapitre, puis l'amener au centre.
  useEffect(() => {
    if (!active) return;
    if (!editing) {
      const c = chapterOfLine(book.chapters, active.line);
      if (c && c.index !== chapterIndex) setChapterIndex(c.index);
    }
    requestAnimationFrame(() => document.getElementById('search-current')?.scrollIntoView({ block: 'center' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.line, active?.start, editing]);

  const closeSearch = () => {
    setSearching(false);
    if (editing && active && editorRef.current) {
      const lines = draft.split('\n');
      let offset = 0;
      for (let i = 0; i < active.line - 1; i++) offset += lines[i].length + 1;
      editorRef.current.focus();
      editorRef.current.setSelectionRange(offset + active.start, offset + active.end);
    }
  };

  // L'éditeur grandit avec son texte : la page défile, et le surlignage placé derrière reste aligné.
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, window.innerHeight * 0.7)}px`;
  }, [draft, editing]);

  const marksFor = (line: number, list: Match[]): Mark[] => {
    const out: Mark[] = [];
    for (const m of list) {
      if (m.line !== line) continue;
      const isCurrent = m === active;
      out.push({ start: m.start, end: m.end, className: isCurrent ? 'hit current' : 'hit', id: isCurrent ? 'search-current' : undefined });
    }
    if (pin && pin.line === line && !searching) out.push({ start: pin.start, end: pin.end, className: 'pin', id: 'pin-mark' });
    return out;
  };

  const backdrop = () => {
    const lines = draft.split('\n');
    const out: ReactNode[] = [];
    lines.forEach((text, i) => {
      const marks = marksFor(i + 1, matches);
      let at = 0;
      for (const m of marks) {
        out.push(text.slice(at, m.start));
        out.push(<mark key={`${i}-${m.start}`} className={m.className} id={m.id}>{text.slice(m.start, m.end)}</mark>);
        at = m.end;
      }
      out.push(text.slice(at) + (i < lines.length - 1 ? '\n' : '\n '));
    });
    return out;
  };

  const where = !editing && active ? chapterOfLine(book.chapters, active.line)?.title : undefined;

  if (!chapter) return <div className="loading">Aucun chapitre reconnu dans ce texte.</div>;

  const body = book.lines.slice(chapter.startLine - 1, chapter.endLine);
  const original = body.join('\n');
  const sceneStarts = new Map(chapterScenes.map((s) => [s.lines[0], s]));

  const selectChapter = (i: number) => {
    if (editing && draft !== original && !confirm('Abandonner les modifications non enregistrées ?')) return;
    setEditing(false);
    setChapterIndex(i);
    setActiveScene(null);
    setPin(null);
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
            <div className="edit-actions">
              <button className="ghost" onClick={() => { setSearching(true); setFocusKey((k) => k + 1); }} title="Rechercher (Ctrl+F)">
                Rechercher
              </button>
              <button className="ghost" onClick={() => { setDraft(original); setEditing(true); setPin(null); }}>
                Modifier le texte
              </button>
            </div>
          ) : (
            <div className="edit-actions">
              <button className="ghost" onClick={() => { setSearching(true); setFocusKey((k) => k + 1); }} title="Rechercher dans le chapitre (Ctrl+F)">
                Rechercher
              </button>
              <button className="ghost" onClick={() => setEditing(false)} disabled={saving}>Annuler</button>
              <button className="primary" onClick={save} disabled={saving || draft === original}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          )}
        </div>

        {searching && (
          <SearchBar
            className="reader-search"
            query={query}
            onQuery={changeQuery}
            count={matches.length}
            current={Math.min(current, Math.max(0, matches.length - 1))}
            onMove={move}
            onClose={closeSearch}
            focusKey={focusKey}
            placeholder={editing ? 'Rechercher dans ce chapitre' : 'Rechercher dans tout le livre'}
            where={where}
          />
        )}

        {editing ? (
          <>
            <p className="hint">Tu modifies ton roman. *Texte entre astérisques* = italique. Les numéros de ligne du storyboard peuvent se décaler si tu ajoutes ou retires des lignes.</p>
            <div className="editor-wrap">
              <div className="editor-backdrop" aria-hidden>{backdrop()}</div>
              <textarea ref={editorRef} className="editor" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck lang="fr" />
            </div>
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
                    <span className="content"><Marked text={line} marks={marksFor(n, matches)} /></span>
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
