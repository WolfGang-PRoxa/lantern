import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Bounds, Display, WindowSettings } from '../types';
import { t } from '../i18n';

const HANDLES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
// Hauteur maximale du plan des écrans, en pixels.
const MAX_HEIGHT = 260;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Rectangle qui contient tous les écrans (bureau de Windows). */
function deskOf(displays: Display[]) {
  const x = Math.min(...displays.map((d) => d.bounds.x));
  const y = Math.min(...displays.map((d) => d.bounds.y));
  const right = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width));
  const bottom = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** Fenêtre ramenée dans les écrans, au moins de la taille minimale, en pixels entiers. */
export function fitBounds(next: Bounds, displays: Display[], min: WindowSettings['min']): Bounds {
  const desk = deskOf(displays);
  const width = Math.round(Math.min(Math.max(next.width, min.width), desk.width));
  const height = Math.round(Math.min(Math.max(next.height, min.height), desk.height));
  return {
    x: Math.round(Math.min(Math.max(next.x, desk.x), desk.x + desk.width - width)),
    y: Math.round(Math.min(Math.max(next.y, desk.y), desk.y + desk.height - height)),
    width,
    height,
  };
}

type Props = {
  displays: Display[];
  bounds: Bounds;
  min: WindowSettings['min'];
  /** À chaque mouvement. */
  onChange: (bounds: Bounds) => void;
  /** À la fin d'un geste ou à chaque appui sur une flèche. */
  onCommit: (bounds: Bounds) => void;
};

// Plan des écrans à l'échelle : le rectangle est la future fenêtre, à déplacer et à redimensionner à la souris ou au
// clavier (flèches ; Maj : pas de 50 px ; Alt : taille).
export default function WindowFrame({ displays, bounds, min, onChange, onCommit }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const desk = useMemo(() => deskOf(displays), [displays]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setScale(Math.min(element.clientWidth / desk.width, MAX_HEIGHT / desk.height)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [desk]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const box = e.currentTarget;
    const side = (e.target as HTMLElement).dataset.side || '';
    const start = { x: e.clientX, y: e.clientY };
    let last = bounds;
    box.setPointerCapture(e.pointerId);

    const onMove = (move: globalThis.PointerEvent) => {
      const dx = (move.clientX - start.x) / scale;
      const dy = (move.clientY - start.y) / scale;
      const next = { ...bounds };
      if (!side) {
        next.x += dx;
        next.y += dy;
      }
      if (side.includes('e')) next.width = Math.min(bounds.width + dx, desk.x + desk.width - bounds.x);
      if (side.includes('s')) next.height = Math.min(bounds.height + dy, desk.y + desk.height - bounds.y);
      // Bords gauche et haut : le bord opposé ne bouge pas.
      if (side.includes('w')) {
        const right = bounds.x + bounds.width;
        next.x = Math.min(Math.max(bounds.x + dx, desk.x), right - min.width);
        next.width = right - next.x;
      }
      if (side.includes('n')) {
        const bottom = bounds.y + bounds.height;
        next.y = Math.min(Math.max(bounds.y + dy, desk.y), bottom - min.height);
        next.height = bottom - next.y;
      }
      last = fitBounds(next, displays, min);
      onChange(last);
    };
    const onEnd = () => {
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onEnd);
      box.removeEventListener('pointercancel', onEnd);
      if (last !== bounds) onCommit(last);
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onEnd);
    box.addEventListener('pointercancel', onEnd);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    if (!arrow || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const step = e.shiftKey ? 50 : 10;
    const [dx, dy] = [arrow[0] * step, arrow[1] * step];
    const next = e.altKey
      ? { ...bounds, width: bounds.width + dx, height: bounds.height + dy }
      : { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
    onCommit(fitBounds(next, displays, min));
  };

  const place = (rect: Bounds) => ({
    left: (rect.x - desk.x) * scale,
    top: (rect.y - desk.y) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });

  return (
    <div className="window-frame" ref={host}>
      <div className="window-frame-desk" style={{ width: desk.width * scale, height: desk.height * scale }}>
        {displays.map((d) => (
          <div
            key={d.id}
            className={d.primary ? 'window-frame-screen primary' : 'window-frame-screen'}
            style={place(d.bounds)}
          >
            <span>
              {t(d.primary ? 'settings.window.mainScreen' : 'settings.window.screen', { index: d.index })} ·{' '}
              {d.bounds.width} × {d.bounds.height}
            </span>
          </div>
        ))}
        <div
          className="window-frame-box"
          role="group"
          tabIndex={0}
          aria-label={t('settings.window.frame')}
          style={place(bounds)}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
        >
          <span className="window-frame-size">
            {bounds.width} × {bounds.height}
          </span>
          {HANDLES.map((side) => (
            <span key={side} className={`window-frame-handle ${side}`} data-side={side} />
          ))}
        </div>
      </div>
    </div>
  );
}
