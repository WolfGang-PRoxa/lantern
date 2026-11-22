import { useEffect, useRef } from 'react';

// Barre de recherche commune à la vue Édition, à l'éditeur et au mode lecture.
// Entrée : occurrence suivante · Maj+Entrée : précédente · Échap : fermer.

type Props = {
  query: string;
  onQuery: (q: string) => void;
  count: number;
  current: number;
  onMove: (delta: 1 | -1) => void;
  onClose: () => void;
  placeholder?: string;
  where?: string;
  focusKey?: number;
  className?: string;
};

export default function SearchBar({
  query,
  onQuery,
  count,
  current,
  onMove,
  onClose,
  placeholder,
  where,
  focusKey,
  className,
}: Props) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusKey]);

  return (
    <div
      className={`search-bar ${className ?? ''}`}
      role="search"
      onPointerUp={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        aria-hidden
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      <input
        ref={input}
        value={query}
        placeholder={placeholder ?? 'Rechercher dans le texte'}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (count) onMove(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            input.current?.select();
          }
        }}
        spellCheck={false}
        aria-label="Texte à rechercher"
      />
      <span className="search-count" aria-live="polite">
        {query.trim() ? (count ? `${current + 1} / ${count}` : 'Aucun résultat') : ''}
      </span>
      {where && count > 0 && <span className="search-where">{where}</span>}
      <button
        onClick={() => onMove(-1)}
        disabled={!count}
        title="Précédent (Maj+Entrée)"
        aria-label="Résultat précédent"
      >
        ↑
      </button>
      <button onClick={() => onMove(1)} disabled={!count} title="Suivant (Entrée)" aria-label="Résultat suivant">
        ↓
      </button>
      <button onClick={onClose} title="Fermer (Échap)" aria-label="Fermer la recherche">
        ×
      </button>
    </div>
  );
}
