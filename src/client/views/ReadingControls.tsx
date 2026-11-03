import type { ReactNode } from 'react';

// Petits contrôles des panneaux du mode lecture (réglages de lecture, style du livre).

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rm-row">
      <div className="rm-row-label">{label}</div>
      {children}
    </div>
  );
}

export function Choice<T extends string>({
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

