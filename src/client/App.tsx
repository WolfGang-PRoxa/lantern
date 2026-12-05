import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setDataGeneration, DATA_CHANGED_EVENT } from './api';
import type { BibleEntry, Book, BookSummary, Storyboard, Support, SyncState } from './types';
import Reader from './views/Reader';
import type { Focus } from './views/Reader';
import StoryboardView from './views/StoryboardView';
import BibleView from './views/BibleView';
import LicenseDialog from './views/LicenseDialog';
import WhatsNewDialog from './views/WhatsNewDialog';
import { BookDetailsDialog, NewBookDialog } from './views/BookDialogs';
import SettingsView from './views/SettingsView';
import ReadingMode from './views/ReadingMode';
import { chapterOfLine } from './text';
import { store } from './store';

type View = 'lecture' | 'storyboard' | 'bible' | 'parametres';

const VIEWS: { id: View; label: string }[] = [
  { id: 'lecture', label: 'Édition' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'bible', label: 'Bible' },
];

const SYNC_LABELS: Record<SyncState['status'], string> = {
  idle: 'Synchronisation',
  syncing: 'Synchronisation…',
  ok: 'Synchronisé',
  signin: 'Se connecter',
  offline: 'Hors ligne',
  blocked: 'Synchro bloquée',
  error: 'Erreur de synchro',
};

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
  const [sync, setSync] = useState<SyncState | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  // Notification : livres reçus d'un autre PC, conflit, déplacement du dossier des livres…
  // settings : la notification propose d'ouvrir Paramètres (compte, conflits).
  const [toast, setToast] = useState<{
    kind: 'ok' | 'error';
    text: string;
    settings?: boolean;
    id: number;
  } | null>(null);
  const pendingSaves = useRef(new Set<Promise<unknown>>());

  // État de la synchronisation, rafraîchi régulièrement et au retour sur la fenêtre.
  const clearFocus = useCallback(() => setFocus(null), []);
  // Bouton « Buy Me a Coffee » (relu en changeant de vue : il peut avoir été masqué dans Paramètres).
  const [support, setSupport] = useState<Support | null>(null);
  useEffect(() => {
    api.support().then(setSupport, () => {});
  }, [view]);
  // Livres reçus d'un autre PC (synchronisation) : le numéro de version des données change, tout est relu.
  const [dataVersion, setDataVersion] = useState(0);
  const knownGeneration = useRef(0);
  const locationShown = useRef(false);
  const knownConflicts = useRef<Set<string> | null>(null);
  const refreshSync = useCallback(() => {
    api.syncState().then(
      (s) => {
        setSync(s);
        // Dossier des livres : déplacement du premier lancement (réussi ou non), signalé une fois.
        const loc = s.location;
        if (loc && !locationShown.current && (loc.error || loc.notice)) {
          locationShown.current = true;
          setToast({ kind: loc.error ? 'error' : 'ok', text: (loc.error || loc.notice) as string, id: Date.now() });
        }
        // Passage d'un ancien dossier Google Drive au service : signalé une fois, puis oublié.
        if (s.notice) {
          setToast({ kind: 'ok', text: s.notice, settings: true, id: Date.now() });
          api.dismissSyncNotice().catch(() => {});
        }
        // Nouveau conflit (fichier modifié sur deux PC) : signalé une fois.
        const fresh = s.conflicts.filter((c) => !knownConflicts.current?.has(c));
        if (knownConflicts.current && fresh.length)
          setToast({
            kind: 'error',
            text:
              fresh.length > 1
                ? `${fresh.length} fichiers ont été modifiés sur deux PC à la fois : la version de ce PC est gardée, celle de l'autre PC est dans le dossier « conflits ».`
                : `${fresh[0]} a été modifié sur deux PC à la fois : la version de ce PC est gardée, celle de l'autre PC est dans le dossier « conflits ».`,
            settings: true,
            id: Date.now(),
          });
        knownConflicts.current = new Set(s.conflicts);
        const g = s.generation;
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
      () => setSync(null),
    );
  }, []);
  useEffect(() => {
    refreshSync();
    const timer = window.setInterval(refreshSync, 20_000);
    window.addEventListener('focus', refreshSync);
    window.addEventListener(DATA_CHANGED_EVENT, refreshSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshSync);
      window.removeEventListener(DATA_CHANGED_EVENT, refreshSync);
    };
  }, [refreshSync]);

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
        refreshSync();
      }
    },
    [slug, refreshSync],
  );

  // Une notification de réussite s'efface seule ; un échec reste affiché jusqu'à sa fermeture.
  useEffect(() => {
    if (toast?.kind !== 'ok') return;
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
      refreshSync();
    }
  };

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
      refreshSync();
    },
    [refreshSync],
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
    refreshSync();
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
    refreshSync();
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
        {sync && (
          <button
            className={`sync-button s-${sync.status}`}
            onClick={() => setView('parametres')}
            title={`${sync.message || 'Synchronisation des livres'}${sync.at ? ` (${new Date(sync.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })})` : ''}`}
          >
            {sync.status === 'syncing' ? (
              <span className="sync-spinner" aria-hidden />
            ) : (
              <span className="sync-dot" aria-hidden />
            )}
            {SYNC_LABELS[sync.status]}
          </button>
        )}
        {support && !support.hidden && (
          <a
            className="support-button"
            href={support.url}
            target="_blank"
            rel="noreferrer noopener"
            title="Soutenir Lantern sur Buy Me a Coffee"
          >
            <span aria-hidden>☕</span> Soutenir
          </a>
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

      {toast && (
        <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          <span>{toast.text}</span>
          {toast.settings && view !== 'parametres' && (
            <button className="ghost small" onClick={() => setView('parametres')}>
              Voir dans Paramètres
            </button>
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

      <WhatsNewDialog />

      {showLicense && book && (
        <LicenseDialog
          book={book}
          onClose={() => setShowLicense(false)}
          onSaved={(b) => {
            setBook(b);
            refreshSync();
          }}
          onError={setError}
        />
      )}

      {view === 'parametres' ? (
        <SettingsView onError={setError} onSynced={refreshSync} />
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
            refreshSync();
          }}
          onBoardChange={saveBoard}
          onError={setError}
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
            refreshSync();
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
