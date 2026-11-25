import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setDataGeneration, DATA_CHANGED_EVENT } from './api';
import type { BibleEntry, Book, BookSummary, GitStatus, Storyboard } from './types';
import Reader from './views/Reader';
import type { Focus } from './views/Reader';
import StoryboardView from './views/StoryboardView';
import BibleView from './views/BibleView';
import LicenseDialog from './views/LicenseDialog';
import { BookDetailsDialog, NewBookDialog } from './views/BookDialogs';
import GitDialog from './views/GitDialog';
import SettingsView from './views/SettingsView';
import ReadingMode from './views/ReadingMode';
import { chapterOfLine } from './text';
import { flushAll } from './autosave';
import { store } from './store';

type View = 'lecture' | 'storyboard' | 'bible' | 'parametres';

const VIEWS: { id: View; label: string }[] = [
  { id: 'lecture', label: 'Édition' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'bible', label: 'Bible' },
];

export default function App() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [slug, setSlug] = useState<string>('');
  const [book, setBook] = useState<Book | null>(null);
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [bible, setBible] = useState<BibleEntry[]>([]);
  const [view, setView] = useState<View>(() => (store.getItem('lantern.view') as View) || 'lecture');
  const [focus, setFocus] = useState<Focus | null>(null);
  const [error, setError] = useState('');
  const [showLicense, setShowLicense] = useState(false);
  const [showNewBook, setShowNewBook] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [showGit, setShowGit] = useState(false);
  const [git, setGit] = useState<GitStatus | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  // Envoi sur GitHub en arrière-plan, et son résultat affiché dans une notification.
  const [pushing, setPushing] = useState(false);
  // conflict : le même passage a changé sur deux PC, la notification propose de choisir la version à garder.
  const [toast, setToast] = useState<{
    kind: 'ok' | 'error';
    text: string;
    reload?: boolean;
    conflict?: boolean;
    id: number;
  } | null>(null);
  const pendingSaves = useRef(new Set<Promise<unknown>>());

  // État Git (nombre de fichiers modifiés), rafraîchi régulièrement et au retour sur la fenêtre.
  const clearFocus = useCallback(() => setFocus(null), []);
  // Livres reçus d'un autre PC (synchronisation) : le numéro de version des données change, tout est relu.
  const [dataVersion, setDataVersion] = useState(0);
  const knownGeneration = useRef(0);
  const locationShown = useRef(false);
  const refreshGit = useCallback(() => {
    api.gitStatus().then(
      (s) => {
        setGit(s);
        // Dossier des livres : déplacement du premier lancement (réussi ou non), signalé une fois.
        const loc = s.sync?.location;
        if (loc && !locationShown.current && (loc.error || loc.notice)) {
          locationShown.current = true;
          setToast({ kind: loc.error ? 'error' : 'ok', text: (loc.error || loc.notice) as string, id: Date.now() });
        }
        const g = s.sync?.generation;
        if (!g) return;
        if (knownGeneration.current && g !== knownGeneration.current) {
          setDataVersion((v) => v + 1);
          setToast({
            kind: 'ok',
            text: "Livres mis à jour : des modifications sont arrivées d'un autre PC.",
            id: Date.now(),
          });
        }
        knownGeneration.current = g;
        setDataGeneration(g);
      },
      () => setGit(null),
    );
  }, []);
  useEffect(() => {
    refreshGit();
    const timer = window.setInterval(refreshGit, 20_000);
    window.addEventListener('focus', refreshGit);
    window.addEventListener(DATA_CHANGED_EVENT, refreshGit);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshGit);
      window.removeEventListener(DATA_CHANGED_EVENT, refreshGit);
    };
  }, [refreshGit]);

  useEffect(() => {
    api.books().then(
      (list) => {
        setBooks(list);
        setLoaded(true);
        const saved = store.getItem('lantern.book');
        if (list.length) setSlug(list.some((b) => b.slug === saved) ? (saved as string) : list[0].slug);
      },
      (e) => setError(e.message),
    );
  }, [dataVersion]);

  useEffect(() => {
    if (!slug) return;
    store.setItem('lantern.book', slug);
    Promise.all([api.book(slug), api.storyboard(slug), api.bible(slug)]).then(
      ([b, s, bi]) => {
        setBook(b);
        setBoard(s);
        setBible(bi);
      },
      (e) => setError(e.message),
    );
  }, [slug, dataVersion]);

  useEffect(() => store.setItem('lantern.view', view), [view]);

  const saveBoard = useCallback(
    async (next: Storyboard) => {
      setBoard(next);
      const save = api.saveStoryboard(slug, next);
      pendingSaves.current.add(save);
      try {
        await save;
      } catch (e) {
        setError((e as Error).message);
      } finally {
        pendingSaves.current.delete(save);
        refreshGit();
      }
    },
    [slug, refreshGit],
  );

  const startPush = (message: string, paths: string[], resolve?: 'mine' | 'theirs') => {
    setShowGit(false);
    setPushing(true);
    setToast(null);
    api
      .gitPush(message, paths, resolve)
      .then(
        (r) => {
          const received =
            r.received > 0
              ? ` ${r.received} modification${r.received > 1 ? 's' : ''} venue${r.received > 1 ? 's' : ''} de GitHub ${r.received > 1 ? 'ont' : 'a'} aussi été récupérée${r.received > 1 ? 's' : ''}.`
              : '';
          setToast({
            kind: 'ok',
            text:
              (r.pushed
                ? `Envoyé sur GitHub${r.committed ? ` (commit ${r.committed})` : ''}.`
                : 'Tout est déjà à jour sur GitHub.') + received,
            reload: r.reloadNeeded,
            id: Date.now(),
          });
        },
        (e) => {
          const conflict = (e as Error & { code?: string }).code === 'SYNC_CONFLICT';
          setToast({
            kind: 'error',
            text: conflict ? (e as Error).message : `Échec de l'envoi : ${(e as Error).message}`,
            conflict,
            id: Date.now(),
          });
        },
      )
      .finally(() => {
        setPushing(false);
        refreshGit();
      });
  };

  // Une notification de réussite s'efface seule ; un échec reste affiché jusqu'à sa fermeture.
  useEffect(() => {
    if (toast?.kind !== 'ok' || toast.reload) return;
    const t = window.setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Suppression définitive d'une image : après les enregistrements en cours du storyboard, pour qu'aucun
  // d'eux ne la remette en place ensuite.
  const deleteImage = async (shotId: string, file: string) => {
    await Promise.allSettled([...pendingSaves.current]);
    try {
      setBoard(await api.deleteImage(slug, shotId, file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      refreshGit();
    }
  };

  // Attend la fin des enregistrements en cours (une note quittée juste avant le clic, par exemple).
  const openGit = async () => {
    await flushAll();
    await Promise.allSettled([...pendingSaves.current]);
    setShowGit(true);
  };

  const changes = git?.available ? git.files.length : 0;
  const unpushed = git?.available ? git.ahead : 0;

  // Nouveau changement à envoyer : le bouton Commit et push sursaute une fois (puis luit doucement tant qu'il reste du travail).
  const [bump, setBump] = useState(0);
  const seen = useRef(0);
  useEffect(() => {
    if (changes > seen.current) setBump((b) => b + 1);
    seen.current = changes;
  }, [changes]);

  // Le mode lecture reprend à la dernière ligne lue si elle est dans le chapitre ouvert dans Édition,
  // sinon au début de ce chapitre. En sortant, Édition s'ouvre sur le chapitre atteint.
  const openReading = () => {
    if (!book) return;
    const chapter = book.chapters[Number(store.getItem(`lantern.${book.slug}.chapter`)) || 0] ?? book.chapters[0];
    const saved = Number(store.getItem(`lantern.${book.slug}.reading.line`)) || 0;
    if (!chapter) setReading(saved || 1);
    else setReading(saved >= chapter.headingLine && saved <= chapter.endLine ? saved : chapter.headingLine);
  };

  const closeReading = (line: number) => {
    if (book?.chapters.length) {
      const chapter = chapterOfLine(book.chapters, line);
      if (line >= book.chapters[0].headingLine) store.setItem(`lantern.${book.slug}.chapter`, String(chapter.index));
    }
    setReading(null);
  };

  const onStyleSaved = useCallback(
    (style: Book['style']) => {
      setBook((b) => (b ? { ...b, style } : b));
      refreshGit();
    },
    [refreshGit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        reading != null ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)
      )
        return;
      if (target.isContentEditable || document.querySelector('.dialog-backdrop')) return;
      if (e.key === 'l' || e.key === 'L') openReading();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (reading != null && book && board) {
    return (
      <ReadingMode
        key={book.slug}
        book={book}
        board={board}
        startLine={reading}
        onClose={closeReading}
        onStyleSaved={onStyleSaved}
        onError={setError}
      />
    );
  }

  // Nouveau livre : il s'ouvre aussitôt dans Édition, prêt à être écrit.
  const onCreated = (b: Book) => {
    setShowNewBook(false);
    setBooks((list) =>
      [...list.filter((x) => x.slug !== b.slug), b].sort((x, y) => x.title.localeCompare(y.title, 'fr')),
    );
    setSlug(b.slug);
    setView('lecture');
    refreshGit();
  };

  const onDetailsSaved = (b: Book) => {
    setBook((cur) =>
      cur && cur.slug === b.slug
        ? { ...cur, title: b.title, untitled: b.untitled, author: b.author, details: b.details }
        : cur,
    );
    setBooks((list) =>
      list.map((x) => (x.slug === b.slug ? { ...x, title: b.title, untitled: b.untitled, author: b.author } : x)),
    );
    refreshGit();
  };

  const goToLine = (line: number, text?: string) => {
    setView('lecture');
    setFocus({ line, text });
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="/favicon.png" alt="" aria-hidden /> Lantern
        </div>
        <div className="book-switch">
          {books.length > 1 ? (
            <select value={slug} onChange={(e) => setSlug(e.target.value)}>
              {books.map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.title}
                </option>
              ))}
            </select>
          ) : (
            <div className="book-title">{book?.title}</div>
          )}
          {book && (
            <button
              className="icon-button"
              onClick={() => setShowDetails(true)}
              title="Fiche du livre : titre, auteur, idée, univers, personnages…"
              aria-label="Fiche du livre"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                aria-hidden
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 3h9l3 3v15H6Z" />
                <path d="M9 9h6M9 13h6M9 17h3" />
              </svg>
            </button>
          )}
          <button
            className="icon-button add-book"
            onClick={() => setShowNewBook(true)}
            title="Ajouter un livre : importer un fichier ou commencer un nouveau livre"
            aria-label="Ajouter un livre"
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
        {book && (
          <button
            className={book.license ? 'license-badge' : 'license-badge missing'}
            onClick={() => setShowLicense(true)}
            title={
              book.license
                ? `${book.license.name} · © ${book.license.year} ${book.license.holder}`
                : 'Aucune licence associée'
            }
          >
            {book.license ? book.license.short : 'Sans licence'}
          </button>
        )}
        {book && board && (
          <button className="read-button" onClick={openReading} title="Mode lecture : le livre seul, page par page (L)">
            <svg
              viewBox="0 0 24 24"
              width="17"
              height="17"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            >
              <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z" />
              <path d="M12 6.5v13" />
            </svg>
            Mode lecture
          </button>
        )}
        <nav className="tabs">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? 'tab active' : 'tab'} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        {git && !(git.available === false && git.reason === 'drive') && (
          <button
            key={bump}
            className={`git-button${pushing ? ' pushing' : changes || unpushed ? ' pending' : ''}${bump && !pushing ? ' bump' : ''}`}
            onClick={openGit}
            disabled={pushing}
            title={
              changes
                ? `${changes} fichier${changes > 1 ? 's' : ''} modifié${changes > 1 ? 's' : ''} depuis le dernier commit`
                : unpushed
                  ? `${unpushed} commit${unpushed > 1 ? 's' : ''} pas encore envoyé${unpushed > 1 ? 's' : ''}`
                  : 'Tout est enregistré dans Git'
            }
          >
            {pushing ? (
              <>
                <span className="git-spinner" aria-hidden /> Envoi en cours…
              </>
            ) : (
              <>Commit et push{(changes || unpushed) > 0 && <span className="git-count">{changes || unpushed}</span>}</>
            )}
          </button>
        )}
        <button
          className={view === 'parametres' ? 'settings-button active' : 'settings-button'}
          onClick={() => setView('parametres')}
          title="Paramètres"
          aria-label="Paramètres"
        >
          ⚙
        </button>
      </header>

      {error && (
        <div className="error" role="alert">
          {error} <button onClick={() => setError('')}>Fermer</button>
        </div>
      )}

      {showGit && (
        <GitDialog
          onClose={() => {
            setShowGit(false);
            refreshGit();
          }}
          onStatus={setGit}
          onPush={startPush}
        />
      )}

      {toast && (
        <div
          className={`toast ${toast.kind}${toast.conflict ? ' choice' : ''}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{toast.text}</span>
          {toast.reload && (
            <button className="ghost small" onClick={() => window.location.reload()}>
              Recharger les fichiers
            </button>
          )}
          {toast.conflict ? (
            <>
              <button className="ghost small" onClick={() => startPush('', [], 'mine')}>
                Garder celle de ce PC
              </button>
              <button className="ghost small" onClick={() => startPush('', [], 'theirs')}>
                Garder celle de l'autre PC
              </button>
            </>
          ) : (
            toast.kind === 'error' && (
              <button className="ghost small" onClick={openGit}>
                Réessayer
              </button>
            )
          )}
          <button className="toast-close" onClick={() => setToast(null)} aria-label="Fermer">
            ×
          </button>
        </div>
      )}

      {showNewBook && <NewBookDialog onClose={() => setShowNewBook(false)} onCreated={onCreated} onError={setError} />}

      {showDetails && book && (
        <BookDetailsDialog
          key={`fiche-${book.slug}`}
          book={book}
          onClose={() => setShowDetails(false)}
          onSaved={onDetailsSaved}
          onError={setError}
        />
      )}

      {showLicense && book && (
        <LicenseDialog
          book={book}
          onClose={() => setShowLicense(false)}
          onSaved={(b) => {
            setBook(b);
            refreshGit();
          }}
          onError={setError}
        />
      )}

      {view === 'parametres' ? (
        <SettingsView onError={setError} onSynced={refreshGit} />
      ) : loaded && !books.length ? (
        <div className="empty-library">
          <h1>Aucun livre pour l'instant</h1>
          <p>Importer un texte déjà écrit, ou commencer un nouveau livre.</p>
          <button className="primary" onClick={() => setShowNewBook(true)}>
            Ajouter un livre
          </button>
        </div>
      ) : !book || !board ? (
        <div className="loading">Chargement…</div>
      ) : view === 'lecture' ? (
        <Reader
          key={book.slug}
          book={book}
          board={board}
          focus={focus}
          onFocused={clearFocus}
          onBookChange={(b) => {
            setBook(b);
            refreshGit();
          }}
          onBoardChange={saveBoard}
          onError={setError}
          head={git?.available ? git.head : null}
        />
      ) : view === 'storyboard' ? (
        <StoryboardView
          slug={slug}
          board={board}
          bible={bible}
          lines={book.lines}
          onChange={saveBoard}
          onBoardReplaced={(b) => {
            setBoard(b);
            refreshGit();
          }}
          onDeleteImage={deleteImage}
          onGoToLine={goToLine}
          onError={setError}
        />
      ) : (
        <BibleView bible={bible} />
      )}
    </div>
  );
}
