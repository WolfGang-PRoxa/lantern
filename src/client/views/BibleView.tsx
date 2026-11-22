import { useMemo, useState } from 'react';
import { renderMarkdown } from '../markdown';
import { codeBlockAfter, resolvePrompt } from '../prompts';
import type { BibleEntry } from '../types';
import { store } from '../store';

const TYPE_LABEL: Record<string, string> = {
  style: 'Style',
  personnage: 'Personnages',
  creature: 'Créatures',
  lieu: 'Lieux',
  objet: 'Objets',
};

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="ghost small"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? 'Copié' : label}
    </button>
  );
}

export default function BibleView({ bible }: { bible: BibleEntry[] }) {
  const [selected, setSelected] = useState(() => store.getItem('lantern.bible') || bible[0]?.id);
  const entry = bible.find((e) => e.id === selected) ?? bible[0];
  const html = useMemo(() => (entry ? renderMarkdown(entry.markdown) : ''), [entry]);
  const sheetPrompt = entry ? resolvePrompt(codeBlockAfter(entry.markdown, 'Planche de référence'), bible) : '';

  const groups = bible.reduce<Record<string, BibleEntry[]>>((acc, e) => {
    (acc[e.type] ||= []).push(e);
    return acc;
  }, {});

  const select = (id: string) => {
    setSelected(id);
    store.setItem('lantern.bible', id);
  };

  return (
    <div className="bible">
      <aside className="bible-list">
        {Object.entries(groups).map(([type, list]) => (
          <div key={type}>
            <h2>{TYPE_LABEL[type] ?? type}</h2>
            {list.map((e) => (
              <button
                key={e.id}
                className={e.id === entry?.id ? 'chapter active' : 'chapter'}
                onClick={() => select(e.id)}
              >
                {e.name}
                {e.token && <span className="count">[{e.token}]</span>}
              </button>
            ))}
          </div>
        ))}
      </aside>
      {!bible.length && (
        <main className="bible-entry">
          <p className="hint">
            Pas encore de fiche pour ce livre : personnages, lieux, créatures et objets s'ajoutent dans le dossier
            bible/ du livre.
          </p>
        </main>
      )}
      {entry && (
        <main className="bible-entry">
          <div className="entry-actions">
            {entry.promptBlock && <Copy text={entry.promptBlock} label="Copier le bloc descriptif" />}
            {sheetPrompt && <Copy text={sheetPrompt} label="Copier le prompt de la planche de référence" />}
            <span className="meta">Fichier : books/…/{entry.file}</span>
          </div>
          <article className="markdown" dangerouslySetInnerHTML={{ __html: html }} />
        </main>
      )}
    </div>
  );
}
