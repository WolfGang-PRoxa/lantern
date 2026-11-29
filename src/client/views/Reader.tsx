import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { api, mediaUrl } from '../api';
import type { Book, Chapter, Scene, Storyboard } from '../types';
import { chapterOfLine, scenesIn } from '../text';
import type { Mark } from '../text';
import { findAll, foldWithMap, locate } from '../search';
import type { Folded, Match } from '../search';
import SearchBar from './SearchBar';
import SceneDialog from './SceneDialog';
import { store } from '../store';
import { registerFlush } from '../autosave';
import { diffLines } from '../linediff';
import type { LineChange } from '../linediff';
import type { Reference } from '../types';

// Onglet Édition : le chapitre ouvert est toujours modifiable, et chaque modification s'enregistre
// toute seule dans le fichier du livre peu après la dernière frappe (puis part vers les autres PC).
// En attendant l'enregistrement (ou s'il échoue), le brouillon de chaque chapitre est gardé sur ce PC.

export type Focus = { line: number; text?: string };

type Props = {
  book: Book;
  board: Storyboard;
  focus: Focus | null;
  onFocused: () => void;
  onBookChange: (b: Book) => void;
  // Découpage modifié dans Édition (scène ajoutée, modifiée ou supprimée) : enregistré dans storyboard.json.
  onBoardChange: (b: Storyboard) => void;
  onError: (msg: string) => void;
};

// Résultat de recherche : ligne comptée dans le chapitre (1 = première ligne du corps du chapitre).
type Hit = Match & { chapter: number };
// Passage cité à surligner, dans le chapitre indiqué.
type Pin = Match & { chapter: number };

const EDIT_WIDTH_KEY = 'lantern.edit.width';
const DEFAULT_EDIT_WIDTH = 760;
const MIN_EDIT_WIDTH = 360;

const draftKey = (slug: string, index: number) => `lantern.${slug}.draft.${index}`;

const bodyOf = (book: Book, c: Chapter) => book.lines.slice(c.startLine - 1, c.endLine).join('\n');

// Brouillon gardé pour ce chapitre, s'il part bien du texte actuel ; sinon null.
function storedDraft(slug: string, index: number, original: string): string | null {
  try {
    const d = JSON.parse(store.getItem(draftKey(slug, index)) || 'null');
    return d && d.original === original && typeof d.text === 'string' && d.text !== original ? d.text : null;
  } catch {
    return null;
  }
}

// Chapitre correspondant dans le texte de référence (dernière relecture) : même titre de préférence, sinon même
// position (chapitre renommé).
function referenceMatch(reference: Reference, chapters: Chapter[], c: Chapter) {
  const byTitle = reference.chapters.filter((o) => o.title === c.title);
  if (byTitle.length === 1) return byTitle[0];
  const same = reference.chapters[c.index];
  if (same && (same.title === c.title || !chapters.some((x) => x.title === same.title))) return same;
  return byTitle[0] ?? null;
}
const referenceChapter = (reference: Reference, chapters: Chapter[], c: Chapter): string[] =>
  referenceMatch(reference, chapters, c)?.lines ?? [];

// Numéro de la prochaine scène : après le plus grand « S<n> » du découpage (S01, S02… S41).
function nextSceneId(scenes: Scene[]) {
  const max = Math.max(0, ...scenes.map((s) => Number(/^S(\d+)$/.exec(s.id)?.[1] ?? 0)));
  return `S${String(max + 1).padStart(2, '0')}`;
}

const CHANGE_LABEL = { added: 'ajoutée', modified: 'modifiée', deleted: 'retirée' } as const;

function forgetDraft(slug: string, index: number) {
  try {
    store.removeItem(draftKey(slug, index));
  } catch {
    // Rien à faire.
  }
}

export default function Reader({ book, board, focus, onFocused, onBookChange, onBoardChange, onError }: Props) {
  const [chapterIndex, setChapterIndex] = useState(() => Number(store.getItem(`lantern.${book.slug}.chapter`)) || 0);
  const [activeScene, setActiveScene] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ index: number; original: string; text: string } | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  const [pin, setPin] = useState<Pin | null>(null);
  // Passage cité introuvable (texte modifié depuis le point relevé), et ligne montrée à la place.
  const [missing, setMissing] = useState<{ text: string; line: number } | null>(null);
  const [flash, setFlash] = useState<{ line: number; key: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const [focusKey, setFocusKey] = useState(0);
  const textRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  // Largeur du texte (et donc des marges sur les côtés), en pixels, gardée sur ce PC.
  // Le curseur va jusqu'à toute la largeur disponible dans la fenêtre.
  const [width, setWidth] = useState(() => Number(store.getItem(EDIT_WIDTH_KEY)) || DEFAULT_EDIT_WIDTH);
  const [room, setRoom] = useState(1600);
  useEffect(() => store.setItem(EDIT_WIDTH_KEY, String(width)), [width]);
  useLayoutEffect(() => {
    const pane = textRef.current;
    if (!pane) return;
    const measure = () => {
      const css = getComputedStyle(pane);
      setRoom(
        Math.max(
          MIN_EDIT_WIDTH,
          Math.floor(pane.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)),
        ),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(pane);
    return () => ro.disconnect();
  }, []);
  const shownWidth = Math.min(width, room);

  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const chapterScenes = useMemo(() => (chapter ? scenesIn(board.scenes, chapter) : []), [board.scenes, chapter]);
  const highlighted = board.scenes.find((s) => s.id === activeScene);

  useEffect(() => store.setItem(`lantern.${book.slug}.chapter`, String(chapterIndex)), [book.slug, chapterIndex]);

  // ----- Texte du chapitre et brouillon -----

  const original = chapter ? bodyOf(book, chapter) : '';
  const draft =
    edit && chapter && edit.index === chapter.index && edit.original === original
      ? edit.text
      : chapter
        ? (storedDraft(book.slug, chapter.index, original) ?? original)
        : '';
  const dirty = draft !== original;
  const draftLines = useMemo(() => draft.split('\n'), [draft]);

  // ----- Modifications depuis la dernière relecture -----
  // Texte de référence propre à ce PC (voir src/server/review.mjs) ; « Marquer comme relu » le remplace par le texte
  // actuel.

  const [reference, setReference] = useState<Reference | null>(null);
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => {
    let stale = false;
    api
      .reference(book.slug)
      .then((c) => !stale && setReference(c.available ? c : null))
      .catch(() => !stale && setReference(null));
    return () => {
      stale = true;
    };
  }, [book.slug]);
  const markReviewed = () => {
    setReviewing(true);
    api
      .markReviewed(book.slug)
      .then((c) => setReference(c.available ? c : null))
      .catch((e) => onError((e as Error).message))
      .finally(() => setReviewing(false));
  };

  const changes = useMemo<LineChange[]>(
    () => (reference && chapter ? diffLines(referenceChapter(reference, book.chapters, chapter), draftLines) : []),
    [reference, book.chapters, chapter, draftLines],
  );
  // Marque de chaque ligne du chapitre (indice dans le brouillon) et lignes précédées d'un retrait.
  const lineChange = useMemo(() => {
    const kinds = new Map<number, 'added' | 'modified'>();
    const deletedBefore = new Set<number>();
    for (const c of changes) {
      if (c.kind === 'deleted') deletedBefore.add(c.start);
      else for (let i = c.start; i < c.end; i++) kinds.set(i, c.kind);
    }
    return { kinds, deletedBefore };
  }, [changes]);
  // Chapitres dont le texte enregistré diffère du texte de référence.
  const changedChapters = useMemo(() => {
    const set = new Set<number>();
    if (!reference) return set;
    for (const c of book.chapters) {
      const was = referenceMatch(reference, book.chapters, c);
      if (!was || was.title !== c.title || was.lines.join('\n') !== bodyOf(book, c)) set.add(c.index);
    }
    return set;
  }, [reference, book]);

  const setDraft = (text: string) => {
    if (!chapter) return;
    setEdit({ index: chapter.index, original, text });
    setPin(null);
  };

  // ----- Enregistrement automatique -----
  // Chapitres à enregistrer (texte de départ et nouveau texte), envoyés l'un après l'autre.

  const queue = useRef(new Map<number, { original: string; text: string }>());
  const saveTimer = useRef<number>();
  const running = useRef<Promise<void> | null>(null);
  const latest = useRef({ slug: book.slug, onBookChange, onError });
  latest.current = { slug: book.slug, onBookChange, onError };

  const saveNow = (): Promise<void> => {
    window.clearTimeout(saveTimer.current);
    if (running.current) return running.current.then(() => (queue.current.size ? saveNow() : undefined));
    if (!queue.current.size) return Promise.resolve();
    const run = (async () => {
      setSaveState('saving');
      let failed = false;
      for (const [index, job] of [...queue.current]) {
        queue.current.delete(index);
        const { slug, onBookChange: changed, onError: fail } = latest.current;
        try {
          const next = await api.saveChapter(slug, index, job.original, job.text);
          // Ce qui a été tapé pendant l'envoi reste dans l'éditeur et partira au prochain enregistrement.
          setEdit((e) => (e && e.index === index ? { index, original: job.text, text: e.text } : e));
          if (!queue.current.has(index)) forgetDraft(slug, index);
          changed(next);
        } catch (e) {
          failed = true;
          fail(`Enregistrement du chapitre impossible : ${(e as Error).message}`);
        }
      }
      running.current = null;
      setSaveState(failed ? 'error' : queue.current.size ? 'pending' : 'saved');
      if (queue.current.size && !failed) await saveNow();
    })();
    running.current = run;
    return run;
  };

  const schedule = (index: number, original: string, text: string) => {
    if (text === original) queue.current.delete(index);
    else queue.current.set(index, { original, text });
    if (!queue.current.size) return;
    setSaveState('pending');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveNow(), 800);
  };

  // Le brouillon est gardé sur ce PC à chaque frappe (et oublié dès qu'il est enregistré), puis enregistré.
  useEffect(() => {
    if (!edit) return;
    try {
      if (edit.text === edit.original) store.removeItem(draftKey(book.slug, edit.index));
      else store.setItem(draftKey(book.slug, edit.index), JSON.stringify({ original: edit.original, text: edit.text }));
    } catch {
      // Stockage indisponible : le brouillon vit le temps de la session.
    }
    schedule(edit.index, edit.original, edit.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit, book.slug]);

  // Un brouillon resté d'une session précédente est enregistré à l'ouverture de son chapitre.
  useEffect(() => {
    if (chapter && !(edit && edit.index === chapter.index) && draft !== original)
      schedule(chapter.index, original, draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.index, original]);

  // En quittant l'onglet : tout ce qui attend est enregistré tout de suite.
  useEffect(() => {
    const unregister = registerFlush(saveNow);
    return () => {
      unregister();
      void saveNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chapitres avec des modifications non enregistrées (point dans la liste).
  const unsaved = useMemo(() => {
    const set = new Set<number>();
    for (const c of book.chapters) {
      if (c.index === chapter?.index ? dirty : storedDraft(book.slug, c.index, bodyOf(book, c)) != null)
        set.add(c.index);
    }
    return set;
  }, [book, chapter?.index, dirty]);

  // ----- Aller à une ligne (et surligner un passage) demandée depuis une autre vue -----

  useEffect(() => {
    if (focus == null) return;
    // Le passage est cherché près de la ligne indiquée, puis dans tout le livre : des lignes ajoutées ou
    // retirées depuis le point relevé peuvent l'avoir déplacé, jusque dans un autre chapitre.
    const hit = focus.text ? locate(book.lines, focus.line, focus.text) : null;
    const target = hit?.line ?? focus.line;
    const c = chapterOfLine(book.chapters, target);
    if (c) setChapterIndex(c.index);
    setPin(
      hit && c && hit.line >= c.startLine
        ? { line: hit.line - c.startLine + 1, start: hit.start, end: hit.end, chapter: c.index }
        : null,
    );
    setMissing(focus.text && !hit ? { text: focus.text, line: target } : null);
    setFlash(hit ? null : { line: target, key: Date.now() });
    const scene = board.scenes.find((s) => target >= s.lines[0] && target <= s.lines[1]);
    setActiveScene(scene ? scene.id : null);
    // Le défilement attend que le chapitre demandé soit affiché (quelques images au plus).
    let tries = 0;
    let frame = 0;
    const scroll = () => {
      const el = hit ? document.getElementById('pin-mark') : document.getElementById(`l-${target}`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      else if (++tries < 60) {
        frame = requestAnimationFrame(scroll);
        return;
      }
      onFocused();
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  // ----- Recherche (Ctrl+F) dans tout le livre, brouillons compris -----

  const foldedChapters = useMemo(
    () =>
      book.chapters.map((c) => {
        const body = bodyOf(book, c);
        return (storedDraft(book.slug, c.index, body) ?? body).split('\n').map(foldWithMap);
      }),
    // Relu à chaque changement de chapitre : les brouillons des autres chapitres ne bougent pas pendant la frappe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [book, chapter?.index, searching],
  );
  const draftFolded = useMemo<Folded[]>(() => (searching ? draftLines.map(foldWithMap) : []), [searching, draftLines]);
  const matches = useMemo<Hit[]>(() => {
    if (!searching || !query.trim()) return [];
    const out: Hit[] = [];
    book.chapters.forEach((c, i) => {
      const lines = c.index === chapter?.index ? draftFolded : foldedChapters[i];
      for (const m of findAll(lines, query)) out.push({ ...m, chapter: c.index });
    });
    return out;
  }, [searching, query, book.chapters, chapter?.index, draftFolded, foldedChapters]);
  const active = matches.length ? matches[Math.min(current, matches.length - 1)] : null;

  // Nouvelle recherche : premier résultat à partir du chapitre affiché.
  const changeQuery = (q: string) => {
    setQuery(q);
    if (!chapter || !q.trim()) return setCurrent(0);
    let count = 0;
    let found = -1;
    for (const c of book.chapters) {
      const lines = c.index === chapter.index ? draftLines.map(foldWithMap) : foldedChapters[c.index];
      const n = findAll(lines, q).length;
      if (found < 0 && c.index >= chapter.index && n) found = count;
      count += n;
    }
    setCurrent(found < 0 ? 0 : found);
  };

  const move = (delta: 1 | -1) =>
    setCurrent((c) =>
      matches.length ? (Math.min(c, matches.length - 1) + delta + matches.length) % matches.length : 0,
    );

  const openSearch = () => {
    setSearching(true);
    setPin(null);
    setFocusKey((k) => k + 1);
  };

  // Le résultat courant : ouvrir son chapitre, puis l'amener au centre.
  useEffect(() => {
    if (!active) return;
    if (active.chapter !== chapter?.index) setChapterIndex(active.chapter);
    requestAnimationFrame(() => document.getElementById('search-current')?.scrollIntoView({ block: 'center' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.chapter, active?.line, active?.start]);

  // Fermer la recherche place le curseur sur le résultat courant.
  const closeSearch = () => {
    setSearching(false);
    const el = editorRef.current;
    if (active && el && active.chapter === chapter?.index) {
      let offset = 0;
      for (let i = 0; i < active.line - 1; i++) offset += draftLines[i].length + 1;
      el.focus({ preventScroll: true });
      el.setSelectionRange(offset + active.start, offset + active.end);
    }
  };

  // ----- Enregistrer -----

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('.dialog-backdrop')) return;
      const key = e.key.toLowerCase();
      if (key === 'f') {
        e.preventDefault();
        openSearch();
      } else if (key === 's') {
        e.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // L'éditeur grandit avec son texte : la page défile, et le surlignage placé derrière reste aligné.
  useLayoutEffect(() => {
    const el = editorRef.current;
    const pane = textRef.current;
    if (!el) return;
    // La mesure passe par une hauteur « auto » : la position de défilement est remise juste après,
    // sinon la page remonterait d'un coup (pendant la frappe, ou en arrivant sur un passage cité).
    const top = pane?.scrollTop ?? 0;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, window.innerHeight * 0.7)}px`;
    if (pane && pane.scrollTop !== top) pane.scrollTop = top;
  }, [draft, chapter?.index]);

  // Bandeau à droite (comme la règle de VS Code) : chaque modification y est placée à la hauteur
  // qu'elle occupe dans toute la page, mesurée sur le calque des lignes.
  const [ruler, setRuler] = useState<
    { top: number; height: number; kind: LineChange['kind']; line: number; label: string }[]
  >([]);
  useLayoutEffect(() => {
    const pane = textRef.current;
    if (!pane || !chapter) return;
    const place = () => {
      const total = pane.scrollHeight || 1;
      const base = pane.getBoundingClientRect().top - pane.scrollTop;
      const rows = pane.querySelectorAll<HTMLElement>('.editor-backdrop > .bl');
      const marks = [];
      for (const c of changes) {
        const first = rows[Math.min(c.start, rows.length - 1)];
        const last = rows[Math.min(Math.max(c.start, c.end - 1), rows.length - 1)];
        if (!first || !last) continue;
        const r1 = first.getBoundingClientRect();
        const r2 = last.getBoundingClientRect();
        // Retrait en fin de chapitre : marqué sous la dernière ligne.
        const y = c.kind === 'deleted' && c.start >= rows.length ? r2.bottom : r1.top;
        const bottom = c.kind === 'deleted' ? y : r2.bottom;
        const count = c.kind === 'deleted' ? c.removed : c.end - c.start;
        marks.push({
          top: ((y - base) / total) * 100,
          height: ((bottom - y) / total) * 100,
          kind: c.kind,
          line: chapter.startLine + Math.min(c.start, rows.length - 1),
          label: `${count} ligne${count > 1 ? 's' : ''} ${CHANGE_LABEL[c.kind]}${count > 1 ? 's' : ''}`,
        });
      }
      setRuler(marks);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(pane);
    const wrap = pane.querySelector('.editor-wrap');
    if (wrap) ro.observe(wrap);
    return () => ro.disconnect();
  }, [changes, chapter, shownWidth]);

  const goToChange = (line: number) => {
    const el = document.getElementById(`l-${line}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash({ line, key: Date.now() });
  };

  // Ajout de chapitre en cours (déclaré avant le retour anticipé : React veut les mêmes hooks à chaque rendu).
  const [adding, setAdding] = useState(false);
  // Titre en cours de modification (renommer le chapitre), et envoi en cours.
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  // Scène ajoutée (scene null, sur les lignes range) ou modifiée.
  const [sceneForm, setSceneForm] = useState<{ scene: Scene | null; range: [number, number] } | null>(null);
  if (!chapter) return <div className="loading">Aucun chapitre reconnu dans ce texte.</div>;

  // ----- Rendu -----

  const marksFor = (local: number): Mark[] => {
    const out: Mark[] = [];
    for (const m of matches) {
      if (m.chapter !== chapter.index || m.line !== local) continue;
      const isCurrent = m === active;
      out.push({
        start: m.start,
        end: m.end,
        className: isCurrent ? 'hit current' : 'hit',
        id: isCurrent ? 'search-current' : undefined,
      });
    }
    if (pin && pin.chapter === chapter.index && pin.line === local && !searching)
      out.push({ start: pin.start, end: pin.end, className: 'pin', id: 'pin-mark' });
    return out;
  };

  const sceneStarts = new Map(chapterScenes.map((s) => [s.lines[0], s]));

  // Calque placé derrière la zone de texte, avec exactement la même mise en page : numéros de ligne,
  // scènes et surlignages s'y dessinent sans toucher au texte.
  const backdrop = () =>
    draftLines.map((text, i) => {
      const n = chapter.startLine + i;
      const scene = sceneStarts.get(n);
      const inScene = highlighted && n >= highlighted.lines[0] && n <= highlighted.lines[1];
      const parts: ReactNode[] = [];
      let at = 0;
      for (const m of marksFor(i + 1)) {
        parts.push(text.slice(at, m.start));
        parts.push(
          <mark key={m.start} className={m.className} id={m.id}>
            {text.slice(m.start, m.end)}
          </mark>,
        );
        at = m.end;
      }
      parts.push(text.slice(at) || (at ? '' : '​'));
      return (
        <div
          key={flash?.line === n ? `${i}-${flash.key}` : i}
          id={`l-${n}`}
          className={`bl${inScene ? ' in-scene' : ''}${scene ? ' scene-start' : ''}${flash?.line === n ? ' flash' : ''}`}
        >
          {scene && (
            <span className="scene-tag" title={scene.title}>
              {scene.id}
            </span>
          )}
          <span className="gutter">{n}</span>
          {lineChange.kinds.has(i) && <span className={`chg-bar ${lineChange.kinds.get(i)}`} />}
          {lineChange.deletedBefore.has(i) && <span className="chg-del" />}
          {i === draftLines.length - 1 && lineChange.deletedBefore.has(draftLines.length) && (
            <span className="chg-del after" />
          )}
          {parts}
        </div>
      );
    });

  const selectChapter = (i: number) => {
    setChapterIndex(i);
    setMissing(null);
    setFlash(null);
    setActiveScene(null);
    setPin(null);
    textRef.current?.scrollTo({ top: 0 });
  };

  const showScene = (s: Scene, line = s.lines[0]) => {
    setActiveScene(s.id);
    document.getElementById(`l-${line}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const where = active ? book.chapters[active.chapter]?.title : undefined;

  // Nouveau chapitre vide à la fin du livre (le texte en cours d'écriture est enregistré avant).
  const addChapter = async () => {
    setAdding(true);
    try {
      await saveNow();
      const next = await api.addChapter(book.slug);
      onBookChange(next);
      selectChapter(next.chapters.length - 1);
      window.setTimeout(() => editorRef.current?.focus(), 50);
    } catch (e) {
      onError(`Ajout du chapitre impossible : ${(e as Error).message}`);
    } finally {
      setAdding(false);
    }
  };

  // ----- Renommer le chapitre -----
  // Seule la ligne de titre change : « Chapitre 1 : … » peut devenir n'importe quel titre.

  const startRename = () => {
    if (chapter.implicit) return;
    setRenaming(chapter.title);
  };

  const rename = async () => {
    if (renaming == null) return;
    const title = renaming.trim();
    if (!title || title === chapter.title) return setRenaming(null);
    setRenameBusy(true);
    try {
      // Le texte en attente part d'abord : les deux enregistrements réécrivent le même fichier.
      await saveNow();
      onBookChange(await api.renameChapter(book.slug, chapter.index, chapter.title, title));
      setRenaming(null);
    } catch (e) {
      onError(`Impossible de renommer le chapitre : ${(e as Error).message}`);
    } finally {
      setRenameBusy(false);
    }
  };

  // ----- Ajouter, modifier ou supprimer une scène -----

  // Lignes de la nouvelle scène : le passage sélectionné dans le texte, sinon tout le chapitre.
  const openNewScene = () => {
    const el = editorRef.current;
    let range: [number, number] = [chapter.headingLine || chapter.startLine, chapter.endLine];
    if (el && el.selectionStart !== el.selectionEnd) {
      const lineAt = (offset: number) => chapter.startLine + draft.slice(0, offset).split('\n').length - 1;
      // Une sélection qui finit juste après un retour à la ligne s'arrête à la ligne d'avant.
      const endOffset = draft[el.selectionEnd - 1] === '\n' ? el.selectionEnd - 1 : el.selectionEnd;
      range = [lineAt(el.selectionStart), Math.max(lineAt(el.selectionStart), lineAt(endOffset))];
    }
    setSceneForm({ scene: null, range });
  };

  const saveScene = (scene: Scene) => {
    const exists = board.scenes.some((s) => s.id === scene.id);
    let scenes: Scene[];
    if (exists) scenes = board.scenes.map((s) => (s.id === scene.id ? scene : s));
    else {
      // Rangée dans l'ordre du texte : avant la première scène qui commence plus loin.
      const at = board.scenes.findIndex((s) => s.lines[0] > scene.lines[0]);
      scenes = at < 0 ? [...board.scenes, scene] : [...board.scenes.slice(0, at), scene, ...board.scenes.slice(at)];
    }
    onBoardChange({ ...board, scenes });
    setSceneForm(null);
    setActiveScene(scene.id);
  };

  const deleteScene = (id: string) => {
    onBoardChange({ ...board, scenes: board.scenes.filter((s) => s.id !== id) });
    setSceneForm(null);
    setActiveScene(null);
  };

  return (
    <div className="reader">
      <aside className="chapters">
        <h2>Chapitres</h2>
        {book.chapters.map((c) => (
          <button
            key={c.index}
            className={c.index === chapter.index ? 'chapter active' : 'chapter'}
            onClick={() => selectChapter(c.index)}
          >
            <span>
              {c.title}
              {unsaved.has(c.index) && (
                <span
                  className="unsaved-dot"
                  title="Modifications pas encore enregistrées"
                  aria-label="Modifications pas encore enregistrées"
                />
              )}
              {!unsaved.has(c.index) && changedChapters.has(c.index) && (
                <span
                  className="since-review"
                  title="Modifié depuis la dernière relecture"
                  aria-label="Modifié depuis la dernière relecture"
                />
              )}
            </span>
            <span className="count">{scenesIn(board.scenes, c).length || ''}</span>
          </button>
        ))}
        <button
          className="ghost add-chapter"
          onClick={addChapter}
          disabled={adding}
          title="Ajoute un chapitre vide à la fin du livre"
        >
          + Ajouter un chapitre
        </button>
      </aside>

      <div className="text-col">
        <main className="text-pane" ref={textRef} style={{ '--edit-width': `${shownWidth}px` } as CSSProperties}>
          {/* Barre d'outils sur toute la largeur : elle ne bouge pas quand la largeur du texte change. */}
          <div className="edit-toolbar">
            {reference && (
              <div className="review-info">
                <span
                  className="diff-count"
                  title="Lignes ajoutées, modifiées ou retirées dans ce chapitre depuis la dernière relecture (repères dans la marge et sur le bandeau à droite)"
                >
                  {changes.length
                    ? `${changes.length} modification${changes.length > 1 ? 's' : ''} depuis la dernière relecture`
                    : 'Aucune modification depuis la dernière relecture'}
                </span>
                {(changes.length > 0 || changedChapters.size > 0) && (
                  <button
                    className="ghost small"
                    onClick={markReviewed}
                    disabled={reviewing || dirty}
                    title={
                      dirty
                        ? 'Disponible une fois le chapitre enregistré'
                        : 'Le texte actuel de tout le livre devient la référence : les repères des modifications disparaissent'
                    }
                  >
                    Marquer comme relu
                  </button>
                )}
              </div>
            )}
            <div className="edit-actions">
              <span
                className={`save-state ${dirty && saveState !== 'error' ? 'pending' : saveState}`}
                aria-live="polite"
              >
                {saveState === 'error'
                  ? "Échec de l'enregistrement"
                  : dirty || saveState === 'saving' || saveState === 'pending'
                    ? 'Enregistrement…'
                    : saveState === 'saved'
                      ? 'Enregistré'
                      : ''}
              </span>
              <label
                className="width-control"
                title="Largeur du texte : réduire pour élargir les marges sur les côtés (double-clic : largeur par défaut)"
                onDoubleClick={() => setWidth(DEFAULT_EDIT_WIDTH)}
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
                  <path d="M4 5v14M20 5v14M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5" />
                </svg>
                <input
                  type="range"
                  min={MIN_EDIT_WIDTH}
                  max={room}
                  step={10}
                  value={shownWidth}
                  onChange={(e) => setWidth(Number(e.target.value) >= room ? 9999 : Number(e.target.value))}
                  aria-label="Largeur du texte"
                />
                <span className="value">
                  {shownWidth >= room ? 'max' : `${Math.round((shownWidth / room) * 100)} %`}
                </span>
              </label>
              <button className="ghost" onClick={openSearch} title="Rechercher dans tout le livre (Ctrl+F)">
                Rechercher
              </button>
            </div>
          </div>
          <div className="text-header">
            {renaming != null ? (
              <form
                className="rename-chapter"
                onSubmit={(e) => {
                  e.preventDefault();
                  void rename();
                }}
              >
                <input
                  autoFocus
                  value={renaming}
                  onChange={(e) => setRenaming(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                  onFocus={(e) => e.target.select()}
                  disabled={renameBusy}
                  aria-label="Nouveau titre du chapitre"
                  maxLength={200}
                />
                <button className="primary" disabled={renameBusy || !renaming.trim()}>
                  {renameBusy ? 'Enregistrement…' : 'Renommer'}
                </button>
                <button type="button" className="ghost" disabled={renameBusy} onClick={() => setRenaming(null)}>
                  Annuler
                </button>
              </form>
            ) : (
              <>
                <h1
                  onDoubleClick={startRename}
                  title={chapter.implicit ? undefined : 'Double-clic pour renommer le chapitre'}
                >
                  {chapter.implicit ? 'Texte' : chapter.title}
                </h1>
                {!chapter.implicit && (
                  <button
                    className="ghost small"
                    onClick={startRename}
                    title="Changer le titre du chapitre, « Chapitre 1 » compris"
                  >
                    Renommer
                  </button>
                )}
              </>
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
              placeholder="Rechercher dans tout le livre"
              where={where}
            />
          )}

          {missing && (
            <div className="missing-passage" role="status">
              <span>
                Passage « {missing.text} » introuvable dans le texte actuel : il a sans doute été modifié depuis ce
                point relevé. La ligne {missing.line} est affichée à la place.
              </span>
              <button onClick={() => setMissing(null)} aria-label="Fermer">
                ×
              </button>
            </div>
          )}

          {chapter.implicit && (
            <p className="hint">
              Pas encore de chapitres : une ligne « Chapitre 1 », « Prologue » ou « # Titre au choix » commence un
              chapitre, ou « + Ajouter un chapitre » à gauche.
            </p>
          )}
          <p className="hint">
            *Texte entre astérisques* = italique. Le texte s'enregistre tout seul, puis part vers tes autres PC. Les
            numéros de ligne du storyboard peuvent se décaler si des lignes sont ajoutées ou retirées.
          </p>
          <div className="editor-wrap">
            <div className="editor-backdrop" aria-hidden>
              {backdrop()}
            </div>
            <textarea
              key={chapter.index}
              ref={editorRef}
              className="editor"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck
              lang="fr"
              aria-label={`Texte du chapitre ${chapter.title}`}
            />
          </div>
        </main>
        {ruler.length > 0 && (
          <div className="change-ruler" aria-label="Modifications depuis la dernière relecture">
            {ruler.map((m, k) => (
              <button
                key={k}
                className={`ruler-mark ${m.kind}`}
                style={{ top: `${m.top}%`, height: m.kind === 'deleted' ? undefined : `${m.height}%` }}
                title={`Ligne ${m.line} : ${m.label} depuis la dernière relecture`}
                aria-label={`Ligne ${m.line} : ${m.label}`}
                onClick={() => goToChange(m.line)}
              />
            ))}
          </div>
        )}
      </div>

      <aside className="scenes-pane">
        <h2>Scènes du chapitre</h2>
        {chapterScenes.length === 0 && <p className="hint">Pas encore de découpage pour ce chapitre.</p>}
        {chapterScenes.map((s) => (
          <section key={s.id} className={s.id === activeScene ? 'scene-card active' : 'scene-card'}>
            <button className="scene-head" onClick={() => showScene(s)}>
              <span className="scene-id">{s.id}</span> {s.title}
              <span className="meta">
                {[s.place, s.moment].filter(Boolean).join(' · ') || `l. ${s.lines[0]}-${s.lines[1]}`}
              </span>
            </button>
            {s.id === activeScene && (
              <div className="scene-actions">
                <span className="meta">
                  l. {s.lines[0]}-{s.lines[1]} ·{' '}
                  {s.shots.length ? `${s.shots.length} plan${s.shots.length > 1 ? 's' : ''}` : 'aucun plan'}
                </span>
                <button className="link" onClick={() => setSceneForm({ scene: s, range: s.lines })}>
                  Modifier
                </button>
              </div>
            )}
            {s.id === activeScene && (
              <ol className="shot-list">
                {s.shots.map((p) => {
                  const fav =
                    p.images.find((im) => im.status === 'favorite') ?? p.images.find((im) => im.status === 'gardee');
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
        <button
          className="ghost add-chapter"
          onClick={openNewScene}
          title="Ajoute une scène au découpage de ce chapitre (sélectionner un passage du texte avant choisit ses lignes)"
        >
          + Ajouter une scène
        </button>
      </aside>
      {sceneForm && (
        <SceneDialog
          scene={sceneForm.scene}
          newId={nextSceneId(board.scenes)}
          range={sceneForm.range}
          chapter={chapter}
          lines={book.lines}
          onSave={saveScene}
          onDelete={() => sceneForm.scene && deleteScene(sceneForm.scene.id)}
          onClose={() => setSceneForm(null)}
        />
      )}
    </div>
  );
}
