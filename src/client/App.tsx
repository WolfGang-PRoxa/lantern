import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { BibleEntry, Book, BookSummary, Storyboard } from './types';
import Reader from './views/Reader';
import StoryboardView from './views/StoryboardView';
import BibleView from './views/BibleView';

type View = 'lecture' | 'storyboard' | 'bible';

const VIEWS: { id: View; label: string }[] = [
  { id: 'lecture', label: 'Lecture' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'bible', label: 'Bible' },
];

export default function App() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [slug, setSlug] = useState<string>('');
  const [book, setBook] = useState<Book | null>(null);
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [bible, setBible] = useState<BibleEntry[]>([]);
  const [view, setView] = useState<View>(() => (localStorage.getItem('lantern.view') as View) || 'lecture');
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.books().then((list) => {
      setBooks(list);
      if (list.length) setSlug(localStorage.getItem('lantern.book') || list[0].slug);
    }, (e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!slug) return;
    localStorage.setItem('lantern.book', slug);
    Promise.all([api.book(slug), api.storyboard(slug), api.bible(slug)]).then(
      ([b, s, bi]) => {
        setBook(b);
        setBoard(s);
        setBible(bi);
      },
      (e) => setError(e.message),
    );
  }, [slug]);

  useEffect(() => localStorage.setItem('lantern.view', view), [view]);

  const saveBoard = useCallback(
    async (next: Storyboard) => {
      setBoard(next);
      try {
        await api.saveStoryboard(slug, next);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [slug],
  );

  const goToLine = (line: number) => {
    setView('lecture');
    setFocusLine(line);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>◉</span> Lantern
        </div>
        {books.length > 1 ? (
          <select value={slug} onChange={(e) => setSlug(e.target.value)}>
            {books.map((b) => (
              <option key={b.slug} value={b.slug}>{b.title}</option>
            ))}
          </select>
        ) : (
          <div className="book-title">{book?.title}</div>
        )}
        <nav className="tabs">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? 'tab active' : 'tab'} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
      </header>

      {error && (
        <div className="error" role="alert">
          {error} <button onClick={() => setError('')}>Fermer</button>
        </div>
      )}

      {!book || !board ? (
        <div className="loading">Chargement…</div>
      ) : view === 'lecture' ? (
        <Reader
          book={book}
          board={board}
          focusLine={focusLine}
          onFocused={() => setFocusLine(null)}
          onBookChange={setBook}
          onError={setError}
        />
      ) : view === 'storyboard' ? (
        <StoryboardView slug={slug} board={board} bible={bible} onChange={saveBoard} onBoardReplaced={setBoard} onGoToLine={goToLine} onError={setError} />
      ) : (
        <BibleView bible={bible} />
      )}
    </div>
  );
}
