import { useEffect, useState } from 'react';
import { renderMarkdown } from '../markdown';
import { api } from '../api';
import type { Book, LicenseOption } from '../types';

type Props = { book: Book; onClose: () => void; onSaved: (b: Book) => void; onError: (msg: string) => void };

export default function LicenseDialog({ book, onClose, onSaved, onError }: Props) {
  const [options, setOptions] = useState<LicenseOption[]>([]);
  const [editing, setEditing] = useState(!book.license);
  const [id, setId] = useState(book.license?.id ?? 'tous-droits-reserves');
  const [holder, setHolder] = useState(book.license?.holder ?? book.author ?? '');
  const [year, setYear] = useState(book.license?.year ?? String(new Date().getFullYear()));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.licenses().then(setOptions, (e) => onError(e.message));
  }, [onError]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selected = options.find((o) => o.id === id);

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await api.saveLicense(book.slug, { id, holder, year }));
      setEditing(false);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-label="Licence du livre" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Licence : {book.title}</h2>
          <button className="ghost small" onClick={onClose}>
            Fermer
          </button>
        </header>

        {!editing && book.license ? (
          <>
            <p className="license-badge big">{book.license.short}</p>
            <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(book.licenseText) }} />
            <div className="dialog-actions">
              <span className="meta">
                Fichier : books/{book.slug}/{book.license.file}
              </span>
              <button className="ghost" onClick={() => setEditing(true)}>
                Changer la licence
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              Licence
              <select value={id} onChange={(e) => setId(e.target.value)}>
                {options.map((o, i) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {i === 0 ? ' (la plus stricte)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {selected && <p className="hint">{selected.summary}</p>}
            <div className="field-row">
              <label className="field">
                Titulaire des droits
                <input value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Prénom Nom" />
              </label>
              <label className="field small">
                Année
                <input value={year} onChange={(e) => setYear(e.target.value)} />
              </label>
            </div>
            <p className="hint">
              La licence couvre le texte et tout ce qui en est dérivé dans le dossier du livre (bible, storyboard,
              prompts, images). Elle est enregistrée dans <code>book.json</code> et rédigée dans <code>LICENSE.md</code>
              .
            </p>
            <div className="dialog-actions">
              {book.license && (
                <button className="ghost" onClick={() => setEditing(false)} disabled={saving}>
                  Annuler
                </button>
              )}
              <button className="primary" onClick={save} disabled={saving || !holder.trim()}>
                {saving ? 'Enregistrement…' : 'Enregistrer la licence'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
