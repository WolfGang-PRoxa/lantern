import { useMemo, useState } from 'react';
import { renderMarkdown } from '../markdown';
import { codeBlockAfter, resolvePrompt } from '../prompts';
import type { BibleEntry } from '../types';
import { store } from '../store';
import { t } from '../i18n';

// Types de fiche (champ type des fichiers de la bible) : libellés bible.type.<type> dans les dictionnaires.
const TYPES = ['style', 'personnage', 'creature', 'lieu', 'objet'];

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
      {done ? t('bible.copied') : label}
    </button>
  );
}

// Titre de la section du prompt de la planche de référence, en français ou en anglais.
const REFERENCE_SHEET = '(?:Planche de référence|Reference sheet)';

export default function BibleView({ bible }: { bible: BibleEntry[] }) {
  const [selected, setSelected] = useState(() => store.getItem('lantern.bible') || bible[0]?.id);
  const entry = bible.find((e) => e.id === selected) ?? bible[0];
  const html = useMemo(() => (entry ? renderMarkdown(entry.markdown) : ''), [entry]);
  const sheetPrompt = entry ? resolvePrompt(codeBlockAfter(entry.markdown, REFERENCE_SHEET), bible) : '';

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
            <h2>{TYPES.includes(type) ? t(`bible.type.${type}`) : type}</h2>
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
          <p className="hint">{t('bible.empty')}</p>
        </main>
      )}
      {entry && (
        <main className="bible-entry">
          <div className="entry-actions">
            {entry.promptBlock && <Copy text={entry.promptBlock} label={t('bible.copyBlock')} />}
            {sheetPrompt && <Copy text={sheetPrompt} label={t('bible.copySheet')} />}
            <span className="meta">{t('license.dialog.file', { path: `books/…/${entry.file}` })}</span>
          </div>
          <article className="markdown" dangerouslySetInnerHTML={{ __html: html }} />
        </main>
      )}
    </div>
  );
}
