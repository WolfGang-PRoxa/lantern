import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { renderMarkdown } from '../markdown';
import type { Settings } from '../types';

// Nouveautés affichées une fois après une mise à jour (Paramètres › « Afficher les nouveautés après une mise à jour »).
export default function WhatsNewDialog() {
  const [news, setNews] = useState<Settings['whatsNew']>(null);

  useEffect(() => {
    api.settings().then(
      (s) => setNews(s.whatsNew),
      () => {},
    );
  }, []);

  const close = useCallback(() => {
    setNews(null);
    api.whatsNewSeen().catch(() => {});
  }, []);

  useEffect(() => {
    if (!news) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [news, close]);

  if (!news) return null;
  return (
    <div className="dialog-backdrop" onClick={close}>
      <div className="dialog" role="dialog" aria-label="Nouveautés" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Nouveautés de Lantern {news.version}</h2>
          <button className="ghost small" onClick={close}>
            Fermer
          </button>
        </header>
        <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(news.notes) }} />
        <div className="dialog-actions">
          <span className="meta">Réglage : Paramètres › Mises à jour.</span>
          <button className="primary" onClick={close}>
            Compris
          </button>
        </div>
      </div>
    </div>
  );
}
