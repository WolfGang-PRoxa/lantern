import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { mediaUrl } from '../api';
import type { Book, Scene, Shot, Storyboard } from '../types';
import { Inline, chapterOfLine, lineKind, splitTitle } from '../text';

// Mode lecture : le livre seul, en plein écran, avec des pages à tourner.
// Trois dispositions (page, double page, défilement continu) et des réglages de confort
// (thème, police, taille, interligne, marges, justification, illustrations du storyboard).
// Les réglages et la position de lecture restent sur ce PC (localStorage).

type Layout = 'page' | 'double' | 'scroll';
type Theme = 'papier' | 'sepia' | 'nuit' | 'lantern';
type Font = 'livre' | 'georgia' | 'moderne';
type Spacing = 'serre' | 'normal' | 'aere';
type Margins = 'etroites' | 'normales' | 'larges';

type Prefs = {
  layout: Layout;
  theme: Theme;
  font: Font;
  size: number;
  spacing: Spacing;
  margins: Margins;
  justify: boolean;
  illustrations: boolean;
  animation: boolean;
};

const DEFAULTS: Prefs = {
  layout: 'page',
  theme: 'sepia',
  font: 'livre',
  size: 19,
  spacing: 'normal',
  margins: 'normales',
  justify: true,
  illustrations: true,
  animation: true,
};

const PREFS_KEY = 'lantern.reading';
const MIN_SIZE = 14;
const MAX_SIZE = 30;

const LAYOUTS: { id: Layout; label: string; title: string }[] = [
  { id: 'page', label: 'Page', title: 'Une page à la fois' },
  { id: 'double', label: 'Double page', title: 'Deux pages côte à côte, comme un livre ouvert' },
  { id: 'scroll', label: 'Défilement', title: 'Tout le livre en défilement continu' },
];

const THEMES: { id: Theme; label: string }[] = [
  { id: 'papier', label: 'Papier' },
  { id: 'sepia', label: 'Sépia' },
  { id: 'nuit', label: 'Nuit' },
  { id: 'lantern', label: 'Lantern' },
];

const FONTS: { id: Font; label: string; family: string }[] = [
  { id: 'livre', label: 'Palatino', family: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" },
  { id: 'georgia', label: 'Georgia', family: "Georgia, Cambria, 'Times New Roman', serif" },
  { id: 'moderne', label: 'Sans', family: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
];

const SPACINGS: { id: Spacing; label: string; value: number }[] = [
  { id: 'serre', label: 'Serré', value: 1.45 },
  { id: 'normal', label: 'Normal', value: 1.65 },
  { id: 'aere', label: 'Aéré', value: 1.9 },
];

// Largeur maximale de la ligne, en multiples de la taille du texte.
const MARGINS: { id: Margins; label: string; measure: number }[] = [
  { id: 'etroites', label: 'Étroites', measure: 40 },
  { id: 'normales', label: 'Normales', measure: 33 },
  { id: 'larges', label: 'Larges', measure: 27 },
];

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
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
};

export default function ReadingMode({ book, board, startLine, onClose }: Props) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [panel, setPanel] = useState<'reglages' | 'sommaire' | null>(null);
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

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Stockage indisponible : les réglages valent pour cette session.
    }
  }, [prefs]);

  // Position de lecture : la première ligne visible.
  const remember = useCallback(
    (n: number) => {
      anchor.current = n;
      setLine(n);
      try {
        localStorage.setItem(positionKey(book.slug), String(n));
      } catch {
        // Position non retenue, sans gravité.
      }
    },
    [book.slug],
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
        <p key={n} className={`rm-p ${kind}${first && kind === 'text' ? ' first' : ''}`} data-line={n}>
          <Inline text={text} />
        </p>,
      );
    };

    // Page de titre, puis les éventuelles lignes placées avant le premier chapitre.
    let titleLine = 0;
    const front: number[] = [];
    for (let n = 1; n < firstHeading; n++) {
      const t = book.lines[n - 1].trim();
      if (!titleLine && t === book.title.trim()) titleLine = n;
      else if (t || front.length) front.push(n);
    }
    out.push(
      <section key="title" className="rm-title-page" data-line={titleLine || 1}>
        <h1>{book.title}</h1>
        {book.author && <div className="rm-author">{book.author}</div>}
        <div className="rm-ornament" aria-hidden>❦</div>
      </section>,
    );
    while (front.length && !book.lines[front[front.length - 1] - 1].trim()) front.pop();
    front.forEach((n, i) => paragraph(n, i === 0));

    for (const c of chapters) {
      const { label, name } = splitTitle(c.title);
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
  }, [book, chapters, firstHeading, illustrations, prefs.illustrations]);

  // ----- Géométrie -----

  const scroll = prefs.layout === 'scroll';
  const narrow = box.w < 700;
  const double = prefs.layout === 'double' && box.w >= 900;
  const cols = double ? 2 : 1;
  const padX = narrow ? 22 : 56;
  const measure = (MARGINS.find((m) => m.id === prefs.margins) ?? MARGINS[1]).measure * prefs.size;
  const pageBudget = double ? (box.w - 32) / 2 : box.w - (narrow ? 0 : 32);
  const textW = Math.max(160, Math.floor(Math.min(measure, pageBudget - 2 * padX)));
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
    flow.querySelectorAll<HTMLElement>('[data-line]').forEach((el) => list.push({ line: Number(el.dataset.line), page: pageOf(el) }));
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
  }, [scroll, box.w, box.h, stride, textH, cols, prefs.size, prefs.font, prefs.spacing, prefs.justify, content, relayout]);

  useEffect(() => {
    if (!instant) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)));
    return () => cancelAnimationFrame(id);
  }, [instant]);

  const go = useCallback(
    (p: number, at?: number) => {
      const target = Math.min(lastPage, Math.max(0, p - (p % step)));
      setPage(target);
      remember(at ?? lineAtPage(target));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastPage, step, starts, remember],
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
  }, [scroll, prefs.size, prefs.font, prefs.spacing, prefs.margins, prefs.justify, content, relayout]);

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

  const next = () => go(page + step);
  const prev = () => go(page - step);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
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

  let status = '';
  let chapterStatus = '';
  if (scroll) {
    status = `${Math.round(progress * 100)} %`;
  } else {
    status = double && page + 1 < pages ? `Pages ${page + 1}-${page + 2} sur ${pages}` : `Page ${page + 1} sur ${pages}`;
    const c = chapterAtPage(page + step - 1);
    if (c) {
      const nextStart = headingPages[c.index + 1] ?? pages;
      const left = nextStart - (page + step);
      chapterStatus = left > 0 ? `${left} page${left > 1 ? 's' : ''} avant la fin du chapitre` : 'Fin du chapitre';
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
    transition: prefs.animation && !instant ? 'transform 0.45s cubic-bezier(0.22, 0.7, 0.2, 1)' : 'none',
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
      style={scroll ? undefined : flowStyle}
      lang="fr"
    >
      {content}
      <div className="rm-end" ref={endRef} aria-hidden>
        <span>❦</span>
      </div>
    </div>
  );

  return (
    <div
      className={`reading-mode${chrome || panel ? '' : ' chrome-hidden'}`}
      data-theme={prefs.theme}
      style={rootStyle}
      ref={rootRef}
      tabIndex={-1}
      onMouseMove={showChrome}
    >
      <div
        className="rm-bar rm-top"
        onMouseEnter={() => (overBars.current = true)}
        onMouseLeave={() => (overBars.current = false)}
      >
        <button className="rm-button" onClick={close} title="Quitter le mode lecture (Échap)">
          <span aria-hidden>←</span> Quitter
        </button>
        <div className="rm-where">
          <span className="rm-booktitle">{book.title}</span>
          {currentChapter && <span className="rm-chap"> · {currentChapter.title}</span>}
        </div>
        <div className="rm-tools">
          <button
            className={panel === 'sommaire' ? 'rm-button on' : 'rm-button'}
            onClick={() => setPanel(panel === 'sommaire' ? null : 'sommaire')}
            title="Sommaire"
          >
            Sommaire
          </button>
          <button
            className={panel === 'reglages' ? 'rm-button on' : 'rm-button'}
            onClick={() => setPanel(panel === 'reglages' ? null : 'reglages')}
            title="Affichage et typographie"
          >
            <span className="rm-aa">Aa</span>
          </button>
          <button className="rm-button" onClick={toggleFullscreen} title={fullscreen ? 'Quitter le plein écran (F)' : 'Plein écran (F)'}>
            {fullscreen ? 'Fenêtre' : 'Plein écran'}
          </button>
        </div>

        {panel === 'sommaire' && (
          <div className="rm-panel rm-toc" role="dialog" aria-label="Sommaire">
            <h3>Sommaire</h3>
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

        {panel === 'reglages' && (
          <div className="rm-panel rm-settings" role="dialog" aria-label="Réglages de lecture">
            <Row label="Affichage">
              <Choice options={LAYOUTS} value={prefs.layout} onChange={(v) => set('layout', v)} />
            </Row>
            {prefs.layout === 'double' && box.w < 900 && <p className="rm-note">Fenêtre trop étroite : une seule page est affichée.</p>}
            <Row label="Thème">
              <div className="rm-swatches">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    className={prefs.theme === t.id ? 'rm-swatch on' : 'rm-swatch'}
                    data-swatch={t.id}
                    onClick={() => set('theme', t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Taille">
              <div className="rm-size">
                <button className="rm-step" onClick={() => set('size', Math.max(MIN_SIZE, prefs.size - 1))} disabled={prefs.size <= MIN_SIZE} aria-label="Réduire le texte">
                  A−
                </button>
                <input
                  type="range"
                  min={MIN_SIZE}
                  max={MAX_SIZE}
                  value={prefs.size}
                  onChange={(e) => set('size', Number(e.target.value))}
                  aria-label="Taille du texte"
                />
                <button className="rm-step big" onClick={() => set('size', Math.min(MAX_SIZE, prefs.size + 1))} disabled={prefs.size >= MAX_SIZE} aria-label="Agrandir le texte">
                  A+
                </button>
                <span className="rm-value">{prefs.size} px</span>
              </div>
            </Row>
            <Row label="Police">
              <Choice options={FONTS} value={prefs.font} onChange={(v) => set('font', v)} fontPreview />
            </Row>
            <Row label="Interligne">
              <Choice options={SPACINGS} value={prefs.spacing} onChange={(v) => set('spacing', v)} />
            </Row>
            <Row label="Marges">
              <Choice options={MARGINS} value={prefs.margins} onChange={(v) => set('margins', v)} />
            </Row>
            <label className="rm-check">
              <input type="checkbox" className="switch" checked={prefs.justify} onChange={(e) => set('justify', e.target.checked)} />
              Texte justifié
            </label>
            <label className="rm-check">
              <input type="checkbox" className="switch" checked={prefs.illustrations} onChange={(e) => set('illustrations', e.target.checked)} />
              <span>
                Illustrations du storyboard
                <span className="rm-note">
                  {illustrations.size ? 'Images favorites ou gardées, placées au début de leur plan.' : 'Aucune image favorite ou gardée pour le moment.'}
                </span>
              </span>
            </label>
            <label className="rm-check">
              <input type="checkbox" className="switch" checked={prefs.animation} onChange={(e) => set('animation', e.target.checked)} />
              Animation des pages
            </label>
            <div className="rm-settings-foot">
              <button className="rm-link" onClick={() => setPrefs({ ...DEFAULTS, layout: prefs.layout })}>
                Réglages par défaut
              </button>
            </div>
          </div>
        )}
      </div>

      {scroll ? (
        <div className="rm-scroll" ref={(el) => { scrollRef.current = el; stageRef.current = el; }} onScroll={onScroll} tabIndex={-1} onClick={() => setPanel(null)}>
          {bookFlow}
        </div>
      ) : (
        <div className="rm-stage" ref={stageRef} onWheel={onWheel} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          {box.w > 0 && (
            <div className={`rm-book${double ? ' double' : ''}${narrow ? ' narrow' : ''}`} style={{ width: cols * stride, height: pageH }}>
              {Array.from({ length: cols }, (_, i) => {
                const p = page + i;
                const side = double ? (i === 0 ? 'left' : 'right') : 'single';
                return (
                  <div key={i} className={`rm-sheet ${side}`} style={{ left: i * stride, width: stride }}>
                    <div className="rm-running" style={{ height: headH }}>{running(p, side)}</div>
                    <div className="rm-folio" style={{ height: footH }}>{folio(p)}</div>
                  </div>
                );
              })}
              <div className="rm-window" style={{ left: padX, top: headH, width: cols * textW + (cols - 1) * gap, height: textH }}>
                {bookFlow}
              </div>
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
          <button className="rm-turn" onClick={prev} disabled={page === 0} aria-label="Page précédente">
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
            aria-label="Position dans le livre"
          />
          <div className="rm-status">
            <span>{status}</span>
            {chapterStatus && <span className="rm-muted">{chapterStatus}</span>}
            {!scroll && <span className="rm-muted">{Math.round(percent * 100)} %</span>}
          </div>
        </div>
        {!scroll && (
          <button className="rm-turn" onClick={next} disabled={page >= lastPage} aria-label="Page suivante">
            ›
          </button>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rm-row">
      <div className="rm-row-label">{label}</div>
      {children}
    </div>
  );
}

function Choice<T extends string>({
  options,
  value,
  onChange,
  fontPreview,
}: {
  options: { id: T; label: string; title?: string; family?: string }[];
  value: T;
  onChange: (v: T) => void;
  fontPreview?: boolean;
}) {
  return (
    <div className="rm-choice" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'on' : ''}
          title={o.title}
          style={fontPreview && o.family ? { fontFamily: o.family } : undefined}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

