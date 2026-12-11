import { useEffect, useState } from 'react';
import { renderMarkdown } from '../markdown';
import { api } from '../api';
import type { Book, LicenseOption } from '../types';
import { t } from '../i18n';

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
      <div className="dialog" role="dialog" aria-label={t('license.dialog.label')} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{t('license.dialog.title', { title: book.untitled ? t('book.untitled') : book.title })}</h2>
          <button className="ghost small" onClick={onClose}>
            {t('common.close')}
          </button>
        </header>

        {!editing && book.license ? (
          <>
            <p className="license-badge big">{book.license.short}</p>
            <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(book.licenseText) }} />
            <div className="dialog-actions">
              <span className="meta">
                {t('license.dialog.file', { path: `books/${book.slug}/${book.license.file}` })}
              </span>
              <button className="ghost" onClick={() => setEditing(true)}>
                {t('license.dialog.change')}
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              {t('license.dialog.licence')}
              <select value={id} onChange={(e) => setId(e.target.value)}>
                {options.map((o, i) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {i === 0 ? ` ${t('license.dialog.strictest')}` : ''}
                  </option>
                ))}
              </select>
            </label>
            {selected && <p className="hint">{selected.summary}</p>}
            <div className="field-row">
              <label className="field">
                {t('license.dialog.holder')}
                <input
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                  placeholder={t('license.dialog.holder.placeholder')}
                />
              </label>
              <label className="field small">
                {t('license.dialog.year')}
                <input value={year} onChange={(e) => setYear(e.target.value)} />
              </label>
            </div>
            <p className="hint">
              {t('license.dialog.hint.before')} <code>book.json</code> {t('license.dialog.hint.middle')}{' '}
              <code>LICENSE.md</code>.
            </p>
            <div className="dialog-actions">
              {book.license && (
                <button className="ghost" onClick={() => setEditing(false)} disabled={saving}>
                  {t('common.cancel')}
                </button>
              )}
              <button className="primary" onClick={save} disabled={saving || !holder.trim()}>
                {saving ? t('common.saving') : t('license.dialog.save')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
