import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { api, mediaUrl } from '../api';
import type { Book, BookStyle, Scene, Shot, Storyboard } from '../types';
import { COLOR_FIELDS, bookStyleProps } from '../bookStyle';
import type { ColorKey } from '../bookStyle';
import BookStylePanel from './BookStylePanel';
import type { SaveState } from './BookStylePanel';
import { Choice, Row } from './ReadingControls';
import { Marked, chapterOfLine, lineKind, splitTitle } from '../text';
import type { Mark } from '../text';
import { findAll, foldWithMap } from '../search';
import SearchBar from './SearchBar';
import { store } from '../store';
import { t } from '../i18n';

// Mode lecture : le livre seul, en plein écran, avec des pages à tourner.
// Trois dispositions (page, double page, défilement continu) et des réglages de confort
// (thème, police, taille, interligne, marges, justification, illustrations du storyboard).
// Les réglages et la position de lecture restent sur ce PC.
// Le style du livre (décor, couleurs autour du texte) est enregistré avec le livre, dans book.json.

type Layout = 'page' | 'double' | 'scroll';
type Theme = 'papier' | 'sepia' | 'nuit' | 'lantern';
type Font = 'livre' | 'georgia' | 'moderne';
type Spacing = 'serre' | 'normal' | 'aere';

type Prefs = {
  layout: Layout;
  theme: Theme;
  font: Font;
  size: number;
  spacing: Spacing;
  justify: boolean;
  illustrations: boolean;
  animation: boolean;
  // Largeur du texte en mode Page et Défilement, en % de la largeur de l'écran ; « auto » = le maximum.
  width: number;
  widthAuto: boolean;
  // Afficher le style propre au livre par-dessus le thème de lecture.
  bookStyle: boolean;
};

const DEFAULTS: Prefs = {
  layout: 'page',
  theme: 'sepia',
  font: 'livre',
  size: 19,
  spacing: 'normal',
  justify: true,
  illustrations: true,
  animation: true,
  width: 60,
  widthAuto: false,
  bookStyle: true,
};

const PREFS_KEY = 'lantern.reading';
const MIN_SIZE = 14;
const MIN_WIDTH = 30;
const MAX_WIDTH = 100;
const FLIP_MS = 750;
const MAX_SIZE = 30;

// Libellés (label, title) : clés des dictionnaires (src/locales).
const LAYOUTS: { id: Layout; label: string; title: string }[] = [
  { id: 'page', label: 'reading.layout.page', title: 'reading.layout.page.title' },
  { id: 'double', label: 'reading.layout.double', title: 'reading.layout.double.title' },
  { id: 'scroll', label: 'reading.layout.scroll', title: 'reading.layout.scroll.title' },
];

const THEMES: { id: Theme; label: string }[] = [
  { id: 'papier', label: 'reading.theme.paper' },
  { id: 'sepia', label: 'reading.theme.sepia' },
  { id: 'nuit', label: 'reading.theme.night' },
  { id: 'lantern', label: 'Lantern' },
];

const FONTS: { id: Font; label: string; family: string }[] = [
  {
    id: 'livre',
    label: 'Palatino',
    family: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
  },
  { id: 'georgia', label: 'Georgia', family: "Georgia, Cambria, 'Times New Roman', serif" },
  { id: 'moderne', label: 'reading.font.sans', family: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
];

const SPACINGS: { id: Spacing; label: string; value: number }[] = [
  { id: 'serre', label: 'reading.spacing.tight', value: 1.45 },
  { id: 'normal', label: 'reading.spacing.normal', value: 1.65 },
  { id: 'aere', label: 'reading.spacing.airy', value: 1.9 },
];

// Double page : longueur de ligne maximale, en multiples de la taille du texte.
const DOUBLE_MEASURE = 33;

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(store.getItem(PREFS_KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
}

const positionKey = (slug: string) => `lantern.${slug}.reading.line`;

type Illustration = { key: string; scene: Scene; shot: Shot; file: string };

type Props = {
  book: Book;
  board: Storyboard;
  startLine: number;
  onClose: (line: number) => void;
  onStyleSaved: (style: BookStyle) => void;
  onError: (msg: string) => void;
};

// Couleurs du thème de lecture (pour proposer un point de départ aux couleurs du livre) : lues sur un
// élément témoin qui porte le thème sans le style du livre.
function themeColorsOf(theme: Theme): Record<ColorKey, string> {
  const probe = document.createElement('div');
  probe.className = 'reading-mode';
  probe.dataset.theme = theme;
  probe.style.visibility = 'hidden';
  document.body.appendChild(probe);
  const css = getComputedStyle(probe);
  const read = (v: string) => css.getPropertyValue(v).trim();
  const out = {} as Record<ColorKey, string>;
  for (const f of COLOR_FIELDS) {
    const value = read(f.cssVar) || read('--rm-text');
    out[f.key] = /^#[0-9a-f]{6}$/i.test(value) ? value : '#808080';
  }
  probe.remove();
  return out;
}

export default function ReadingMode({ book, board, startLine, onClose, onStyleSaved, onError }: Props) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [panel, setPanel] = useState<'reglages' | 'sommaire' | 'style' | null>(null);
  const [style, setStyle] = useState<BookStyle>(book.style ?? {});
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [chrome, setChrome] = useState(true);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [starts, setStarts] = useState<{ line: number; page: number }[]>([]);
  const [instant, setInstant] = useState(true);
  const [relayout, setRelayout] = useState(0);
  const [line, setLine] = useState(startLine);
  const [progress, setProgress] = useState(0);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const [focusKey, setFocusKey] = useState(0);
  const [flip, setFlip] = useState<{ dir: 1 | -1; from: number; id: number } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const anchor = useRef(startLine);
  const hideTimer = useRef<number>();
  const overBars = useRef(false);
  const wheelLock = useRef(0);
  const pointer = useRef<{ x: number; y: number; type: string } | null>(null);

  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) => setPrefs((p) => ({ ...p, [key]: value }));

  // ----- Style du livre : affiché aussitôt, enregistré peu après le dernier changement -----

  const pendingStyle = useRef<BookStyle | null>(null);
  const saveTimer = useRef<number>();
  const saveStyleNow = useCallback(async () => {
    window.clearTimeout(saveTimer.current);
    const next = pendingStyle.current;
    if (!next) return;
    pendingStyle.current = null;
    setSaveState('saving');
    try {
      const { style: saved } = await api.saveStyle(book.slug, next);
      onStyleSaved(saved);
      setSaveState(pendingStyle.current ? 'saving' : 'saved');
    } catch (e) {
      setSaveState('error');
      onError((e as Error).message);
    }
  }, [book.slug, onStyleSaved, onError]);
  const changeStyle = (next: BookStyle) => {
    setStyle(next);
    pendingStyle.current = next;
    setSaveState('saving');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(saveStyleNow, 500);
  };
  // En quittant le mode lecture, le dernier changement est enregistré tout de suite.
  useEffect(() => () => void saveStyleNow(), [saveStyleNow]);
  const uploadDecor = async (file: File) => {
    await saveStyleNow();
    setSaveState('saving');
    try {
      const { style: saved } = await api.uploadDecor(book.slug, file);
      setStyle(saved);
      onStyleSaved(saved);
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
      onError((e as Error).message);
    }
  };
  const themeColors = useMemo(() => themeColorsOf(prefs.theme), [prefs.theme]);
  const applied = prefs.bookStyle ? style : {};
  const ornament = applied.ornament === 'aucun' ? '' : (applied.ornament ?? '❦');
  const { vars: styleVars, attrs: styleAttrs } = bookStyleProps(applied, book.slug);
  // Réglages du style qui changent la hauteur des titres ou des débuts de chapitre : il faut refaire la mise en page.
  const typeKey = `${applied.titleFont ?? ''}|${applied.dropCap ?? ''}`;

  useEffect(() => {
    try {
      store.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Stockage indisponible : les réglages valent pour cette session.
    }
  }, [prefs]);

  // Position de lecture : la première ligne visible.
  const remember = useCallback(
    (n: number) => {
      anchor.current = n;
      setLine(n);
      store.setItem(positionKey(book.slug), String(n));
      // Le chapitre atteint devient aussi celui d'Édition : la lecture reprend là, même si Lantern a été
      // fermé directement depuis le mode lecture.
      if (book.chapters.length && n >= book.chapters[0].headingLine) {
        store.setItem(`lantern.${book.slug}.chapter`, String(chapterOfLine(book.chapters, n).index));
      }
    },
    [book.slug, book.chapters],
  );

  // ----- Contenu -----

  const illustrations = useMemo(() => {
    const byLine = new Map<number, Illustration[]>();
    for (const scene of board.scenes) {
      for (const shot of scene.shots) {
        const img = shot.images.find((i) => i.status === 'favorite') ?? shot.images.find((i) => i.status === 'gardee');
        if (!img || !shot.textLines) continue;
        const at = shot.textLines[0];
        byLine.set(at, [...(byLine.get(at) ?? []), { key: shot.id, scene, shot, file: img.file }]);
      }
    }
    return byLine;
  }, [board.scenes]);

  const chapters = book.chapters;
  const firstHeading = chapters.length ? chapters[0].headingLine : book.lines.length + 1;

  // ----- Recherche -----

  const folded = useMemo(() => book.lines.map(foldWithMap), [book.lines]);
  const shown = useMemo(() => {
    // Lignes affichées comme paragraphes (le titre du livre et les titres de chapitres sont mis en forme à part).
    const set = new Set<number>();
    const heads = new Set(chapters.map((c) => c.headingLine));
    book.lines.forEach((l, i) => {
      if (l.trim() && !heads.has(i + 1) && !(i + 1 < firstHeading && l.trim() === book.title.trim())) set.add(i + 1);
    });
    return set;
  }, [book.lines, book.title, chapters, firstHeading]);
  const matches = useMemo(
    () => (searching && query.trim() ? findAll(folded, query).filter((m) => shown.has(m.line)) : []),
    [searching, query, folded, shown],
  );
  const active = matches.length ? matches[Math.min(current, matches.length - 1)] : null;
  const marksByLine = useMemo(() => {
    const map = new Map<number, Mark[]>();
    for (const m of matches) {
      const mark: Mark =
        m === active
          ? { start: m.start, end: m.end, className: 'hit current' }
          : { start: m.start, end: m.end, className: 'hit' };
      map.set(m.line, [...(map.get(m.line) ?? []), mark]);
    }
    return map;
  }, [matches, active]);

  const content = useMemo(() => {
    const out: ReactNode[] = [];
    const paragraph = (n: number, first: boolean) => {
      const text = book.lines[n - 1];
      const kind = lineKind(text);
      if (prefs.illustrations) {
        for (const ill of illustrations.get(n) ?? []) {
          out.push(
            <figure key={`f-${ill.key}`} className="rm-figure">
              <img src={mediaUrl(book.slug, ill.file)} alt="" onLoad={() => setRelayout((r) => r + 1)} />
              <figcaption>
                {ill.scene.id} · plan {ill.shot.number}
                {ill.shot.framing ? ` · ${ill.shot.framing}` : ''}
              </figcaption>
            </figure>,
          );
        }
      }
      if (kind === 'empty') {
        out.push(<div key={n} className="rm-gap" data-line={n} />);
        return;
      }
      out.push(
        <p key={n} className={`rm-p rm-${kind}${first && kind === 'text' ? ' first' : ''}`} data-line={n}>
          <Marked text={text} marks={marksByLine.get(n)} />
        </p>,
      );
    };

    // Page de titre, puis les éventuelles lignes placées avant le premier chapitre.
    let titleLine = 0;
    const front: number[] = [];
    for (let n = 1; n < firstHeading; n++) {
      const line = book.lines[n - 1].trim();
      if (!titleLine && line === book.title.trim()) titleLine = n;
      else if (line || front.length) front.push(n);
    }
    out.push(
      <section key="title" className="rm-title-page" data-line={titleLine || 1}>
        <h1>{book.title}</h1>
        {book.author && <div className="rm-author">{book.author}</div>}
        {ornament && (
          <div className="rm-ornament" aria-hidden>
            {ornament}
          </div>
        )}
      </section>,
    );
    while (front.length && !book.lines[front[front.length - 1] - 1].trim()) front.pop();
    front.forEach((n, i) => paragraph(n, i === 0));

    for (const c of chapters) {
      const { label, name } = splitTitle(c.title);
      if (!c.implicit)
        out.push(
          <header key={`h-${c.index}`} className="rm-chapter" data-line={c.headingLine} data-chapter={c.index}>
            {label && <div className="rm-chapter-label">{label}</div>}
            <h2>{name}</h2>
          </header>,
        );
      // Les lignes vides en début et fin de chapitre ne servent qu'à séparer les titres.
      let from = c.startLine;
      let to = c.endLine;
      while (from <= to && !book.lines[from - 1].trim()) from++;
      while (to >= from && !book.lines[to - 1].trim()) to--;
      for (let n = from; n <= to; n++) paragraph(n, n === from);
    }
    return out;
  }, [
    book.slug,
    book.lines,
    book.title,
    book.author,
    chapters,
    firstHeading,
    illustrations,
    prefs.illustrations,
    marksByLine,
    ornament,
  ]);

  // ----- Géométrie -----

  const scroll = prefs.layout === 'scroll';
  const narrow = box.w < 700;
  const double = prefs.layout === 'double' && box.w >= 900;
  const cols = double ? 2 : 1;
  const padX = narrow ? 22 : 56;
  // Page et Défilement : largeur choisie en % de l'écran (Auto = tout l'écran).
  // Double page : chaque page occupe la moitié de l'écran, avec une longueur de ligne confortable.
  const maxSheet = box.w - (narrow ? 0 : 32);
  const share = prefs.widthAuto ? 1 : Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, prefs.width)) / 100;
  const textW = double
    ? Math.max(160, Math.floor(Math.min(DOUBLE_MEASURE * prefs.size, maxSheet / 2 - 2 * padX)))
    : Math.max(160, Math.floor(Math.min(maxSheet, prefs.widthAuto ? maxSheet : box.w * share) - 2 * padX));
  const scrollW = prefs.widthAuto ? box.w : Math.max(320, Math.round(box.w * share));
  const gap = 2 * padX;
  const stride = textW + gap;
  const headH = 52;
  const footH = 48;
  const pageH = Math.max(260, box.h - (narrow ? 0 : 28));
  const textH = Math.max(160, pageH - headH - footH);
  const step = cols;
  const lastPage = Math.max(0, pages - 1 - ((pages - 1) % step));
  const spacing = (SPACINGS.find((s) => s.id === prefs.spacing) ?? SPACINGS[1]).value;
  const family = (FONTS.find((f) => f.id === prefs.font) ?? FONTS[0]).family;

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measureBox = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measureBox();
    const ro = new ResizeObserver(measureBox);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scroll]);

  useEffect(() => {
    document.fonts?.ready.then(() => setRelayout((r) => r + 1));
  }, []);

  const pageOfLine = useCallback(
    (n: number, list = starts) => {
      let p = 0;
      for (const s of list) {
        if (s.line > n) break;
        p = s.page;
      }
      return p;
    },
    [starts],
  );

  const lineAtPage = (p: number, list = starts) => {
    let before = list[0]?.line ?? 1;
    for (const s of list) {
      if (s.page === p) return s.line;
      if (s.page > p) break;
      before = s.line;
    }
    return before;
  };

  // Mise en page : compte les pages et retrouve la position de lecture après chaque changement.
  useLayoutEffect(() => {
    if (scroll || !box.w) return;
    const flow = flowRef.current;
    const end = endRef.current;
    if (!flow || !end) return;
    const left = flow.getBoundingClientRect().left;
    const pageOf = (el: Element) => Math.max(0, Math.floor((el.getBoundingClientRect().left - left + 2) / stride));
    const list: { line: number; page: number }[] = [];
    flow
      .querySelectorAll<HTMLElement>('[data-line]')
      .forEach((el) => list.push({ line: Number(el.dataset.line), page: pageOf(el) }));
    const total = pageOf(end) + 1;
    setPages(total);
    setStarts(list);
    const last = Math.max(0, total - 1 - ((total - 1) % cols));
    let p = 0;
    for (const s of list) {
      if (s.line > anchor.current) break;
      p = s.page;
    }
    setPage(Math.min(last, p - (p % cols)));
    setInstant(true);
  }, [
    scroll,
    box.w,
    box.h,
    stride,
    textH,
    cols,
    prefs.size,
    prefs.font,
    prefs.spacing,
    prefs.justify,
    content,
    relayout,
    typeKey,
  ]);

  useEffect(() => {
    if (!instant) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)));
    return () => cancelAnimationFrame(id);
  }, [instant]);

  // animate : page tournée (double page) ou glissée (page simple), seulement pour la page voisine.
  const go = useCallback(
    (p: number, at?: number, animate = false) => {
      const target = Math.min(lastPage, Math.max(0, p - (p % step)));
      if (animate && double && prefs.animation && Math.abs(target - page) === 2) {
        setFlip({ dir: target > page ? 1 : -1, from: page, id: Date.now() });
      } else if (!animate) {
        setFlip(null);
      }
      setPage(target);
      remember(at ?? lineAtPage(target));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastPage, step, starts, remember, double, prefs.animation, page],
  );

  // ----- Défilement continu -----

  const scrollLines = useRef<HTMLElement[]>([]);

  useLayoutEffect(() => {
    if (!scroll) return;
    const box = scrollRef.current;
    if (!box) return;
    scrollLines.current = Array.from(box.querySelectorAll<HTMLElement>('[data-line]'));
    const target = scrollLines.current.find((el) => Number(el.dataset.line) >= anchor.current);
    if (target) box.scrollTop = target.offsetTop - 32;
    updateScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scroll, prefs.size, prefs.font, prefs.spacing, scrollW, prefs.justify, content, relayout, typeKey]);

  const scrollTick = useRef(0);
  const updateScroll = () => {
    const box = scrollRef.current;
    if (!box) return;
    const els = scrollLines.current;
    const top = box.scrollTop + 8;
    let lo = 0;
    let hi = els.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (els[mid].offsetTop + els[mid].offsetHeight > top) hi = mid;
      else lo = mid + 1;
    }
    if (els[lo]) remember(Number(els[lo].dataset.line));
    const max = box.scrollHeight - box.clientHeight;
    setProgress(max > 0 ? box.scrollTop / max : 1);
  };
  const onScroll = () => {
    if (scrollTick.current) return;
    scrollTick.current = requestAnimationFrame(() => {
      scrollTick.current = 0;
      updateScroll();
    });
  };

  const scrollToLine = (n: number) => {
    const box = scrollRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-line="${n}"]`);
    if (box && el) box.scrollTo({ top: el.offsetTop - 32, behavior: prefs.animation ? 'smooth' : 'auto' });
  };

  // ----- Commandes -----

  const close = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onClose(anchor.current);
  }, [onClose]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else rootRef.current?.requestFullscreen().catch(() => {});
  };

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const showChrome = useCallback(() => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!overBars.current) setChrome(false);
    }, 2600);
  }, []);

  useEffect(() => {
    showChrome();
    return () => window.clearTimeout(hideTimer.current);
  }, [showChrome]);

  const openSearch = () => {
    setSearching(true);
    setPanel(null);
    setFocusKey((k) => k + 1);
  };

  // Nouvelle recherche : premier résultat à partir de la position de lecture.
  const changeQuery = (q: string) => {
    setQuery(q);
    const list = findAll(folded, q).filter((m) => shown.has(m.line));
    const i = list.findIndex((m) => m.line >= anchor.current);
    setCurrent(i < 0 ? 0 : i);
  };
  const moveMatch = (delta: 1 | -1) =>
    setCurrent((c) =>
      matches.length ? (Math.min(c, matches.length - 1) + delta + matches.length) % matches.length : 0,
    );

  // Aller au résultat courant : la page qui le contient, ou le défilement jusqu'à lui.
  useEffect(() => {
    if (!active) return;
    const id = requestAnimationFrame(() => {
      const flow = flowRef.current;
      const el = flow?.querySelector<HTMLElement>('mark.current');
      if (!flow || !el) return;
      if (scroll) {
        el.scrollIntoView({ block: 'center' });
        return;
      }
      const p = Math.max(
        0,
        Math.floor((el.getBoundingClientRect().left - flow.getBoundingClientRect().left + 2) / stride),
      );
      if (p < page || p >= page + step) go(p, active.line);
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, starts, scroll]);

  const next = () => go(page + step, undefined, true);
  const prev = () => go(page - step, undefined, true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (panel) setPanel(null);
        else if (!document.fullscreenElement) close();
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
        return;
      }
      if (scroll) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault();
        next();
      } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault();
        prev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        go(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        go(lastPage);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (scroll) scrollRef.current?.focus();
    else rootRef.current?.focus();
  }, [scroll]);

  const onWheel = (e: React.WheelEvent) => {
    if (scroll || panel) return;
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(d) < 4) return;
    const now = Date.now();
    if (now - wheelLock.current < 380) return;
    wheelLock.current = now;
    if (d > 0) next();
    else prev();
  };

  // Clic à gauche ou à droite de la page pour tourner, au centre pour afficher les commandes.
  // Sur écran tactile, un glissement du doigt tourne aussi la page.
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY, type: e.pointerType };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start || panel) {
      setPanel(null);
      return;
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (start.type !== 'mouse' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
      return;
    }
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) return;
    if (window.getSelection()?.toString()) return;
    const rect = stageRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    if (x < 0.33) prev();
    else if (x > 0.67) next();
    else if (chrome) setChrome(false);
    else showChrome();
  };

  // ----- Repères -----

  const currentChapter = chapters.length && line >= firstHeading ? chapterOfLine(chapters, line) : null;
  const headingPages = useMemo(() => chapters.map((c) => pageOfLine(c.headingLine)), [chapters, pageOfLine]);
  const chapterAtPage = (p: number) => {
    let found: number | null = null;
    headingPages.forEach((hp, i) => {
      if (hp <= p) found = i;
    });
    return found == null ? null : chapters[found];
  };

  let status: string;
  let chapterStatus = '';
  if (scroll) {
    status = `${Math.round(progress * 100)} %`;
  } else {
    status =
      double && page + 1 < pages
        ? t('reading.status.pages', { from: page + 1, to: page + 2, total: pages })
        : t('reading.status.page', { page: page + 1, total: pages });
    const c = chapterAtPage(page + step - 1);
    if (c) {
      const nextStart = headingPages[c.index + 1] ?? pages;
      const left = nextStart - (page + step);
      chapterStatus = left > 0 ? t('reading.status.left', { count: left }) : t('reading.status.end');
    }
  }

  const jumpToChapter = (index: number) => {
    const c = chapters[index];
    setPanel(null);
    if (scroll) {
      remember(c.headingLine);
      scrollToLine(c.headingLine);
    } else {
      go(headingPages[index], c.headingLine);
    }
  };

  const percent = scroll ? progress : pages > 1 ? page / lastPage || 0 : 1;

  // ----- Rendu -----

  const rootStyle = {
    ...styleVars,
    '--rm-font': family,
    '--rm-size': `${prefs.size}px`,
    '--rm-leading': spacing,
    '--rm-text-w': `${textW}px`,
    '--rm-col-h': `${textH}px`,
  } as CSSProperties;

  const flowStyle: CSSProperties = {
    width: cols * textW + (cols - 1) * gap,
    height: textH,
    columnCount: cols,
    columnGap: gap,
    transform: `translate3d(${-page * stride}px, 0, 0)`,
    transition: prefs.animation && !instant && !double ? 'transform 0.45s cubic-bezier(0.22, 0.7, 0.2, 1)' : 'none',
  };

  const folio = (p: number) => (p < pages ? p + 1 : '');
  const running = (p: number, side: 'left' | 'right' | 'single') => {
    if (p >= pages || headingPages.includes(p) || p === 0) return '';
    if (side === 'left') return book.title;
    return chapterAtPage(p)?.title ?? book.title;
  };

  const bookFlow = (
    <div
      className={`rm-flow${prefs.justify ? ' justify' : ''}${scroll ? ' scroll' : ''}`}
      ref={flowRef}
      style={scroll ? { maxWidth: scrollW, padding: `48px ${padX}px 30vh` } : flowStyle}
      lang={book.language}
    >
      {content}
      <div className="rm-end" ref={endRef} aria-hidden>
        <span>{ornament || '\u00a0'}</span>
      </div>
    </div>
  );

  return (
    <div
      className={`reading-mode${chrome || panel || searching ? '' : ' chrome-hidden'}`}
      data-theme={prefs.theme}
      {...styleAttrs}
      style={rootStyle}
      ref={rootRef}
      tabIndex={-1}
      onMouseMove={showChrome}
    >
      <div className="rm-decor" aria-hidden />
      <div
        className="rm-bar rm-top"
        onMouseEnter={() => (overBars.current = true)}
        onMouseLeave={() => (overBars.current = false)}
      >
        <button className="rm-button" onClick={close} title={t('reading.quit.title')}>
          <span aria-hidden>←</span> {t('reading.quit')}
        </button>
        {searching ? (
          <SearchBar
            className="rm-search"
            query={query}
            onQuery={changeQuery}
            count={matches.length}
            current={Math.min(current, Math.max(0, matches.length - 1))}
            onMove={moveMatch}
            onClose={() => {
              setSearching(false);
              rootRef.current?.focus();
            }}
            focusKey={focusKey}
            placeholder={t('reading.search.placeholder')}
            where={active ? chapterOfLine(chapters, active.line)?.title : undefined}
          />
        ) : (
          <div className="rm-where">
            <span className="rm-booktitle">{book.title}</span>
            {currentChapter && <span className="rm-chap"> · {currentChapter.title}</span>}
          </div>
        )}
        <div className="rm-tools">
          <button
            className={searching ? 'rm-button on' : 'rm-button'}
            onClick={openSearch}
            title={t('reading.search.title')}
          >
            {t('reader.search')}
          </button>
          <button
            className={panel === 'sommaire' ? 'rm-button on' : 'rm-button'}
            onClick={() => setPanel(panel === 'sommaire' ? null : 'sommaire')}
            title={t('reading.toc')}
          >
            {t('reading.toc')}
          </button>
          <button
            className={panel === 'style' ? 'rm-button on' : 'rm-button'}
            onClick={() => setPanel(panel === 'style' ? null : 'style')}
            title={t('reading.style.title')}
          >
            {t('style.title')}
          </button>
          <button
            className={panel === 'reglages' ? 'rm-button on' : 'rm-button'}
            onClick={() => setPanel(panel === 'reglages' ? null : 'reglages')}
            title={t('reading.settings.title')}
          >
            <span className="rm-aa">Aa</span>
          </button>
          <button
            className="rm-button"
            onClick={toggleFullscreen}
            title={fullscreen ? t('reading.fullscreen.quit') : t('reading.fullscreen.title')}
          >
            {fullscreen ? t('reading.window') : t('reading.fullscreen')}
          </button>
        </div>

        {panel === 'sommaire' && (
          <div className="rm-panel rm-toc" role="dialog" aria-label={t('reading.toc')}>
            <h3>{t('reading.toc')}</h3>
            <ol>
              {chapters.map((c, i) => (
                <li key={c.index}>
                  <button className={currentChapter?.index === c.index ? 'on' : ''} onClick={() => jumpToChapter(i)}>
                    <span>{c.title}</span>
                    {!scroll && <span className="rm-toc-page">{headingPages[i] + 1}</span>}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        {panel === 'style' && (
          <BookStylePanel
            title={book.title}
            style={style}
            enabled={prefs.bookStyle}
            themeColors={themeColors}
            saveState={saveState}
            onEnabled={(on) => set('bookStyle', on)}
            onChange={changeStyle}
            onUpload={uploadDecor}
          />
        )}

        {panel === 'reglages' && (
          <div className="rm-panel rm-settings" role="dialog" aria-label={t('reading.settings')}>
            <Row label="reading.row.layout">
              <Choice options={LAYOUTS} value={prefs.layout} onChange={(v) => set('layout', v)} />
            </Row>
            {prefs.layout === 'double' && box.w < 900 && <p className="rm-note">{t('reading.tooNarrow')}</p>}
            <Row label="reading.row.theme">
              <div className="rm-swatches">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    className={prefs.theme === theme.id ? 'rm-swatch on' : 'rm-swatch'}
                    data-swatch={theme.id}
                    onClick={() => set('theme', theme.id)}
                  >
                    {t(theme.label)}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="reading.row.size">
              <div className="rm-size">
                <button
                  className="rm-step"
                  onClick={() => set('size', Math.max(MIN_SIZE, prefs.size - 1))}
                  disabled={prefs.size <= MIN_SIZE}
                  aria-label={t('reading.size.smaller')}
                >
                  A−
                </button>
                <input
                  type="range"
                  min={MIN_SIZE}
                  max={MAX_SIZE}
                  value={prefs.size}
                  onChange={(e) => set('size', Number(e.target.value))}
                  aria-label={t('reading.size')}
                />
                <button
                  className="rm-step big"
                  onClick={() => set('size', Math.min(MAX_SIZE, prefs.size + 1))}
                  disabled={prefs.size >= MAX_SIZE}
                  aria-label={t('reading.size.bigger')}
                >
                  A+
                </button>
                <span className="rm-value">{prefs.size} px</span>
              </div>
            </Row>
            <Row label="reading.row.font">
              <Choice options={FONTS} value={prefs.font} onChange={(v) => set('font', v)} fontPreview />
            </Row>
            <Row label="reading.row.spacing">
              <Choice options={SPACINGS} value={prefs.spacing} onChange={(v) => set('spacing', v)} />
            </Row>
            {prefs.layout !== 'double' && (
              <Row label="reader.width">
                <div className="rm-size">
                  <button
                    className={prefs.widthAuto ? 'rm-step wide on' : 'rm-step wide'}
                    onClick={() => set('widthAuto', !prefs.widthAuto)}
                    title={t('reading.width.auto')}
                    aria-pressed={prefs.widthAuto}
                  >
                    Auto
                  </button>
                  <input
                    type="range"
                    min={MIN_WIDTH}
                    max={MAX_WIDTH}
                    step={5}
                    value={prefs.width}
                    onChange={(e) => setPrefs((p) => ({ ...p, width: Number(e.target.value), widthAuto: false }))}
                    aria-label={t('reading.width.label')}
                    className={prefs.widthAuto ? 'off' : ''}
                  />
                  <span className="rm-value">{prefs.widthAuto ? 'max' : `${prefs.width} %`}</span>
                </div>
              </Row>
            )}
            <label className="rm-check">
              <input
                type="checkbox"
                className="switch"
                checked={prefs.justify}
                onChange={(e) => set('justify', e.target.checked)}
              />
              {t('reading.justify')}
            </label>
            <label className="rm-check">
              <input
                type="checkbox"
                className="switch"
                checked={prefs.illustrations}
                onChange={(e) => set('illustrations', e.target.checked)}
              />
              <span>
                {t('reading.illustrations')}
                <span className="rm-note">
                  {illustrations.size ? t('reading.illustrations.some') : t('reading.illustrations.none')}
                </span>
              </span>
            </label>
            <label className="rm-check">
              <input
                type="checkbox"
                className="switch"
                checked={prefs.animation}
                onChange={(e) => set('animation', e.target.checked)}
              />
              {t('reading.animation')}
            </label>
            <div className="rm-settings-foot">
              <button
                className="rm-link"
                onClick={() => setPrefs({ ...DEFAULTS, layout: prefs.layout, bookStyle: prefs.bookStyle })}
              >
                {t('reading.defaults')}
              </button>
            </div>
          </div>
        )}
      </div>

      {scroll ? (
        <div
          className="rm-scroll"
          ref={(el) => {
            scrollRef.current = el;
            stageRef.current = el;
          }}
          onScroll={onScroll}
          tabIndex={-1}
          onClick={() => setPanel(null)}
        >
          {bookFlow}
        </div>
      ) : (
        <div
          className="rm-stage"
          ref={stageRef}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          {box.w > 0 && (
            <div
              className={`rm-book${double ? ' double' : ''}${narrow ? ' narrow' : ''}`}
              style={{ width: cols * stride, height: pageH }}
            >
              {Array.from({ length: cols }, (_, i) => {
                const p = page + i;
                const side = double ? (i === 0 ? 'left' : 'right') : 'single';
                return (
                  <div key={i} className={`rm-sheet ${side}`} style={{ left: i * stride, width: stride }}>
                    <div className="rm-running" style={{ height: headH }}>
                      {running(p, side)}
                    </div>
                    <div className="rm-folio" style={{ height: footH }}>
                      {folio(p)}
                    </div>
                  </div>
                );
              })}
              <div
                className="rm-window"
                style={{ left: padX, top: headH, width: cols * textW + (cols - 1) * gap, height: textH }}
              >
                {bookFlow}
              </div>
              {flip && double && (
                <PageFlip
                  key={flip.id}
                  dir={flip.dir}
                  from={flip.from}
                  source={flowRef}
                  geometry={{ stride, textW, textH, padX, headH, footH }}
                  header={running}
                  folio={folio}
                  onDone={() => setFlip((f) => (f?.id === flip.id ? null : f))}
                />
              )}
            </div>
          )}
        </div>
      )}

      <div
        className="rm-bar rm-bottom"
        onMouseEnter={() => (overBars.current = true)}
        onMouseLeave={() => (overBars.current = false)}
      >
        {!scroll && (
          <button className="rm-turn" onClick={prev} disabled={page === 0} aria-label={t('reading.previous')}>
            ‹
          </button>
        )}
        <div className="rm-progress">
          <input
            type="range"
            min={0}
            max={scroll ? 1000 : lastPage}
            step={scroll ? 1 : step}
            value={scroll ? Math.round(progress * 1000) : page}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!scroll) go(v);
              else {
                const box = scrollRef.current;
                if (box) box.scrollTop = (v / 1000) * (box.scrollHeight - box.clientHeight);
              }
            }}
            style={{ '--rm-fill': `${Math.round(percent * 100)}%` } as CSSProperties}
            aria-label={t('reading.position')}
          />
          <div className="rm-status">
            <span>{status}</span>
            {chapterStatus && <span className="rm-muted">{chapterStatus}</span>}
            {!scroll && <span className="rm-muted">{Math.round(percent * 100)} %</span>}
          </div>
        </div>
        {!scroll && (
          <button className="rm-turn" onClick={next} disabled={page >= lastPage} aria-label={t('reading.next')}>
            ›
          </button>
        )}
      </div>
    </div>
  );
}

type Geometry = { stride: number; textW: number; textH: number; padX: number; headH: number; footH: number };
type Side = 'left' | 'right';

// Une page figée : copie du texte mis en page, décalée sur la page voulue, avec son titre courant et son numéro.
function PageFace({
  source,
  page,
  side,
  geometry: g,
  header,
  folio,
  className = '',
  style,
}: {
  source: React.RefObject<HTMLDivElement>;
  page: number;
  side: Side;
  geometry: Geometry;
  header: (p: number, side: Side) => string;
  folio: (p: number) => number | string;
  className?: string;
  style?: CSSProperties;
}) {
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const src = source.current;
    const box = holder.current;
    if (!src || !box) return;
    const copy = src.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    copy.style.transition = 'none';
    copy.style.transform = `translate3d(${-page * g.stride}px, 0, 0)`;
    box.replaceChildren(copy);
  }, [source, page, g.stride]);
  return (
    <div className={`rm-sheet ${side} rm-face ${className}`} style={style}>
      <div className="rm-running" style={{ height: g.headH }}>
        {header(page, side)}
      </div>
      <div className="rm-window" ref={holder} style={{ left: g.padX, top: g.headH, width: g.textW, height: g.textH }} />
      <div className="rm-folio" style={{ height: g.footH }}>
        {folio(page)}
      </div>
      <div className="rm-face-shade" />
    </div>
  );
}

// Double page : la feuille tourne autour de la reliure. En avant, la page de droite se soulève et se
// rabat à gauche en montrant son verso (la nouvelle page de gauche) ; en arrière, l'inverse.
// Derrière la feuille, le livre affiche déjà la double page d'arrivée.
function PageFlip({
  dir,
  from,
  source,
  geometry: g,
  header,
  folio,
  onDone,
}: {
  dir: 1 | -1;
  from: number;
  source: React.RefObject<HTMLDivElement>;
  geometry: Geometry;
  header: (p: number, side: Side) => string;
  folio: (p: number) => number | string;
  onDone: () => void;
}) {
  const leaf = useRef<HTMLDivElement>(null);
  const reveal = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = leaf.current;
    if (!el) return;
    const easing = 'cubic-bezier(0.45, 0.05, 0.25, 1)';
    const turn = el.animate(
      [
        { transform: 'rotateY(0deg)' },
        { transform: `rotateY(${dir > 0 ? -90 : 90}deg) translateZ(1px)`, offset: 0.5 },
        { transform: `rotateY(${dir > 0 ? -180 : 180}deg)` },
      ],
      { duration: FLIP_MS, easing, fill: 'forwards' },
    );
    const [front, back] = Array.from(el.querySelectorAll<HTMLElement>('.rm-face-shade'));
    front?.animate([{ opacity: 0 }, { opacity: 0.45 }], { duration: FLIP_MS / 2, easing: 'ease-in', fill: 'forwards' });
    back?.animate([{ opacity: 0.45 }, { opacity: 0.45, offset: 0.5 }, { opacity: 0 }], {
      duration: FLIP_MS,
      easing: 'ease-out',
      fill: 'forwards',
    });
    reveal.current?.animate([{ opacity: 0.55 }, { opacity: 0 }], {
      duration: FLIP_MS,
      easing: 'ease-in',
      fill: 'forwards',
    });
    turn.finished.then(onDone, () => {});
    return () => turn.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const face = { source, geometry: g, header, folio };
  // En avant : la page de gauche reste, la page de droite tourne (recto : ancienne droite, verso : nouvelle gauche).
  // En arrière : la page de droite reste, la page de gauche tourne (recto : ancienne gauche, verso : nouvelle droite).
  const still =
    dir > 0 ? { page: from, side: 'left' as Side, left: 0 } : { page: from + 1, side: 'right' as Side, left: g.stride };
  const front = dir > 0 ? { page: from + 1, side: 'right' as Side } : { page: from, side: 'left' as Side };
  const back = dir > 0 ? { page: from + 2, side: 'left' as Side } : { page: from - 1, side: 'right' as Side };
  return (
    <div className="rm-flip" aria-hidden>
      <PageFace {...face} page={still.page} side={still.side} style={{ left: still.left, width: g.stride }} />
      <div
        ref={reveal}
        className={`rm-flip-reveal ${dir > 0 ? 'right' : 'left'}`}
        style={{ left: dir > 0 ? g.stride : 0, width: g.stride }}
      />
      <div
        ref={leaf}
        className="rm-leaf"
        style={{
          left: dir > 0 ? g.stride : 0,
          width: g.stride,
          transformOrigin: dir > 0 ? 'left center' : 'right center',
        }}
      >
        <PageFace {...face} page={front.page} side={front.side} className="front" style={{ left: 0, width: '100%' }} />
        <PageFace {...face} page={back.page} side={back.side} className="back" style={{ left: 0, width: '100%' }} />
      </div>
    </div>
  );
}
