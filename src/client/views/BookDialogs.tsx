import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { api } from '../api';
import type { Book, BookDetails, ImportedFile } from '../types';
import { formatNumber, language, t } from '../i18n';

// Ajout d'un livre (fichier importé ou livre vierge) et fiche du livre.
// Aucun champ n'est obligatoire : l'inspiration ne vient pas toujours dès le début, la fiche se complète quand on veut.

type DetailKey = keyof BookDetails;

// Libellé et exemple de chaque champ : book.field.<clé> et book.field.<clé>.placeholder dans les dictionnaires.
const FIELDS: { key: DetailKey; rows?: number }[] = [
  { key: 'pitch', rows: 2 },
  { key: 'synopsis', rows: 5 },
  { key: 'univers', rows: 3 },
  { key: 'personnages', rows: 3 },
  { key: 'themes', rows: 2 },
  { key: 'ton', rows: 2 },
  { key: 'notes', rows: 4 },
];

const ACCEPT = '.txt,.md,.markdown,.docx,.odt';

// Mêmes titres de chapitre que ceux reconnus par Lantern (src/server/library.mjs), « # Titre libre » compris.
const HEADING = /^\s*(Exposition|Prologue|[ÉE]pilogue|Chap(?:itre|ter)?\.?\s*\d+)\b|^#[ \t]+\S/i;

type Form = { title: string; author: string; genre: string; public: string; details: BookDetails };

function DetailsForm({ form, onChange, autoFocus }: { form: Form; onChange: (f: Form) => void; autoFocus?: boolean }) {
  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch });
  const setDetail = (key: DetailKey, value: string) =>
    onChange({ ...form, details: { ...form.details, [key]: value } });
  return (
    <div className="book-form">
      <div className="field-row">
        <label className="field">
          {t('book.field.title')}
          <input
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder={t('book.field.title.placeholder')}
            autoFocus={autoFocus}
          />
        </label>
        <label className="field">
          {t('book.field.author')}
          <input
            value={form.author}
            onChange={(e) => set({ author: e.target.value })}
            placeholder={t('book.field.author.placeholder')}
          />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          {t('book.field.genre')}
          <input
            value={form.genre}
            onChange={(e) => set({ genre: e.target.value })}
            placeholder={t('book.field.genre.placeholder')}
          />
        </label>
        <label className="field">
          {t('book.field.public')}
          <input
            value={form.public}
            onChange={(e) => set({ public: e.target.value })}
            placeholder={t('book.field.public.placeholder')}
          />
        </label>
      </div>
      {FIELDS.map((f) => (
        <label key={f.key} className="field">
          {t(`book.field.${f.key}`)}
          <textarea
            rows={f.rows}
            value={form.details[f.key] ?? ''}
            onChange={(e) => setDetail(f.key, e.target.value)}
            placeholder={t(`book.field.${f.key}.placeholder`)}
          />
        </label>
      ))}
    </div>
  );
}

const emptyForm = (): Form => ({ title: '', author: '', genre: '', public: '', details: {} });

const formOf = (book: Book): Form => ({
  title: book.untitled ? '' : book.title,
  author: book.author ?? '',
  genre: book.details?.genre ?? '',
  public: book.details?.public ?? '',
  details: { ...book.details },
});

const payload = (form: Form) => ({
  title: form.title,
  author: form.author,
  details: { ...form.details, genre: form.genre, public: form.public },
});

function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEscape]);
}

// ----- Ajouter un livre -----

type Step = 'choice' | 'import' | 'form';

type NewProps = { onClose: () => void; onCreated: (book: Book) => void; onError: (msg: string) => void };

export function NewBookDialog({ onClose, onCreated, onError }: NewProps) {
  const [step, setStep] = useState<Step>('choice');
  const [form, setForm] = useState<Form>(emptyForm);
  const [imported, setImported] = useState<(ImportedFile & { name: string }) | null>(null);
  const [reading, setReading] = useState(false);
  const [importError, setImportError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Une fiche commencée ne se perd pas sur un clic à côté : seul le premier écran se ferme ainsi.
  const touched = step !== 'choice';
  useEscape(touched ? () => undefined : onClose);

  const readFile = async (file: File) => {
    setReading(true);
    setImportError('');
    try {
      const r = await api.readImport(file);
      if (!r.text.trim()) throw new Error(t('book.import.noText'));
      setImported({ ...r, name: file.name });
      setForm({
        ...emptyForm(),
        title:
          r.title ||
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_]+/g, ' ')
            .trim(),
        author: r.author,
      });
      setStep('form');
    } catch (e) {
      setImportError((e as Error).message);
    } finally {
      setReading(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void readFile(file);
  };

  const create = async () => {
    setCreating(true);
    try {
      onCreated(await api.createBook({ ...payload(form), text: imported?.text, language: language() }));
    } catch (e) {
      onError((e as Error).message);
      setCreating(false);
    }
  };

  const lines = imported ? imported.text.split('\n') : [];
  const words = imported ? (imported.text.match(/[\p{L}\p{N}’'-]+/gu) ?? []).length : 0;
  const chapters = lines.filter((l) => HEADING.test(l)).length;
  const preview = lines.filter((l) => l.trim()).slice(0, 6);

  return (
    <div className="dialog-backdrop" onClick={touched ? undefined : onClose}>
      <div
        className="dialog new-book"
        role="dialog"
        aria-label={t('app.addBook.label')}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <h2>
            {step === 'choice'
              ? t('app.addBook.label')
              : step === 'import'
                ? t('book.new.import')
                : imported
                  ? t('book.new.imported')
                  : t('book.new.blank')}
          </h2>
          <button className="ghost small" onClick={onClose}>
            {touched ? t('common.cancel') : t('common.close')}
          </button>
        </header>

        {step === 'choice' && (
          <div className="new-book-choices">
            <button className="choice-card" onClick={() => setStep('import')}>
              <svg
                viewBox="0 0 24 24"
                width="30"
                height="30"
                aria-hidden
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
                <path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
              </svg>
              <strong>{t('book.new.import')}</strong>
              <span>{t('book.new.importText')}</span>
            </button>
            <button
              className="choice-card"
              onClick={() => {
                setImported(null);
                setForm(emptyForm());
                setStep('form');
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="30"
                height="30"
                aria-hidden
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z" />
                <path d="M13.5 6.5l4 4" />
              </svg>
              <strong>{t('book.new.start')}</strong>
              <span>{t('book.new.startText')}</span>
            </button>
          </div>
        )}

        {step === 'import' && (
          <>
            <div
              className={`drop-zone${dragging ? ' over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
            >
              {reading ? (
                <span>{t('book.import.reading')}</span>
              ) : (
                <>
                  <strong>{t('book.import.drop')}</strong>
                  <span>{t('book.import.click')}</span>
                </>
              )}
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void readFile(file);
                }}
              />
            </div>
            {importError && (
              <p className="import-error" role="alert">
                {importError}
              </p>
            )}
            <p className="hint">{t('book.import.hint')}</p>
            <div className="dialog-actions">
              <button className="ghost" onClick={() => setStep('choice')}>
                {t('common.back')}
              </button>
            </div>
          </>
        )}

        {step === 'form' && (
          <>
            {imported && (
              <div className="import-summary">
                <div>
                  <strong>{imported.name}</strong>
                  <span className="meta">
                    {' '}
                    · {t('book.import.words', { count: words, n: formatNumber(words) })} ·{' '}
                    {chapters ? t('book.import.chapters', { count: chapters }) : t('book.import.noChapters')}
                  </span>
                </div>
                {!chapters && <p className="hint">{t('book.import.oneBlock')}</p>}
                <blockquote className="import-preview">
                  {preview.map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                </blockquote>
                <button className="ghost small" onClick={() => setStep('import')}>
                  {t('book.import.other')}
                </button>
              </div>
            )}
            <p className="hint">{t('book.new.optional')}</p>
            <DetailsForm form={form} onChange={setForm} autoFocus={!imported} />
            <div className="dialog-actions">
              <span className="meta">{t('book.new.folder')}</span>
              {!imported && (
                <button className="ghost" onClick={() => setStep('choice')} disabled={creating}>
                  {t('common.back')}
                </button>
              )}
              <button className="primary" onClick={create} disabled={creating}>
                {creating ? t('book.new.creating') : imported ? t('book.new.create') : t('book.new.createAndWrite')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ----- Fiche du livre -----
// Chaque modification s'enregistre toute seule peu après la dernière frappe, comme le texte dans Édition.

type DetailsProps = { book: Book; onClose: () => void; onSaved: (book: Book) => void; onError: (msg: string) => void };

export function BookDetailsDialog({ book, onClose, onSaved, onError }: DetailsProps) {
  const [form, setForm] = useState<Form>(() => formOf(book));
  const [state, setState] = useState<'idle' | 'pending' | 'saving' | 'saved'>('idle');
  const latest = useRef(form);
  const saved = useRef(JSON.stringify(payload(form)));
  const timer = useRef<number>();
  const cb = useRef({ onSaved, onError });
  cb.current = { onSaved, onError };

  const flush = async () => {
    window.clearTimeout(timer.current);
    const data = payload(latest.current);
    const key = JSON.stringify(data);
    if (key === saved.current) return;
    setState('saving');
    try {
      const b = await api.saveDetails(book.slug, data);
      saved.current = key;
      cb.current.onSaved(b);
      setState('saved');
    } catch (e) {
      cb.current.onError(t('book.details.saveFailed', { error: (e as Error).message }));
      setState('idle');
    }
  };

  const change = (f: Form) => {
    setForm(f);
    latest.current = f;
    setState('pending');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 800);
  };

  const close = () => {
    void flush();
    onClose();
  };
  useEscape(close);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div
        className="dialog new-book"
        role="dialog"
        aria-label={t('app.bookDetails.label')}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{t('app.bookDetails.label')}</h2>
          <span className={`save-state ${state}`} aria-live="polite">
            {state === 'pending' || state === 'saving'
              ? t('common.saving')
              : state === 'saved'
                ? t('common.saved')
                : ''}
          </span>
          <button className="ghost small" onClick={close}>
            {t('common.close')}
          </button>
        </header>
        <p className="hint">{t('book.details.hint', { slug: book.slug })}</p>
        <DetailsForm form={form} onChange={change} />
      </div>
    </div>
  );
}
