import { useState } from 'react';
import type { Chapter, Scene } from '../types';
import { t } from '../i18n';

// Ajout ou modification d'une scène du découpage (storyboard.json) : titre, lieu, moment, lignes du texte et note.
// Une nouvelle scène commence sans plan ; ses plans s'ajoutent ensuite dans le storyboard.

type Props = {
  // Scène modifiée, ou null pour une nouvelle scène (numérotée `newId`, sur les lignes `range`).
  scene: Scene | null;
  newId: string;
  range: [number, number];
  chapter: Chapter;
  lines: string[];
  onSave: (scene: Scene) => void;
  onDelete: () => void;
  onClose: () => void;
};

// Début d'une ligne du texte, sans les astérisques de l'italique.
const excerpt = (line: string | undefined) => {
  const text = (line ?? '').replace(/\*/g, '').trim();
  return text.length > 90 ? `${text.slice(0, 89).trimEnd()}…` : text;
};

export default function SceneDialog({ scene, newId, range, chapter, lines, onSave, onDelete, onClose }: Props) {
  const [form, setForm] = useState({
    title: scene?.title ?? '',
    place: scene?.place ?? '',
    moment: scene?.moment ?? '',
    start: String(scene?.lines[0] ?? range[0]),
    end: String(scene?.lines[1] ?? range[1]),
    note: scene?.note ?? '',
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const start = Number(form.start);
  const end = Number(form.end);
  const validLine = (n: number) => Number.isInteger(n) && n >= 1 && n <= lines.length;
  const error = !form.title.trim()
    ? t('scene.error.title')
    : !validLine(start) || !validLine(end)
      ? t('scene.error.range', { count: lines.length })
      : start > end
        ? t('scene.error.order')
        : '';
  const outside = !error && (end < chapter.headingLine || start > chapter.endLine);

  // Les images d'une scène sont rangées dans ses plans : on ne supprime pas une scène qui en a.
  const images = scene ? scene.shots.reduce((n, p) => n + p.images.length, 0) : 0;
  const shots = scene?.shots.length ?? 0;

  const save = () => {
    if (error) return;
    onSave({
      id: scene?.id ?? newId,
      title: form.title.trim(),
      place: form.place.trim(),
      moment: form.moment.trim(),
      lines: [start, end],
      note: form.note.trim(),
      shots: scene?.shots ?? [],
    });
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog scene-dialog"
        role="dialog"
        aria-label={scene ? t('scene.edit.label', { id: scene.id }) : t('scene.add.label')}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
        }}
      >
        <header>
          <h2>
            {scene ? t('scene.edit') : t('scene.new')} <span className="scene-id">{scene?.id ?? newId}</span>
          </h2>
          <span className="meta">{chapter.implicit ? t('chapter.implicit') : chapter.title}</span>
        </header>
        <form
          className="book-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="field">
            {t('book.field.title')}
            <input
              autoFocus
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder={t('scene.title.placeholder')}
            />
          </label>
          <div className="field-row">
            <label className="field">
              {t('scene.place')}
              <input
                value={form.place}
                onChange={(e) => set({ place: e.target.value })}
                placeholder={t('scene.place.placeholder')}
              />
            </label>
            <label className="field">
              {t('scene.moment')}
              <input
                value={form.moment}
                onChange={(e) => set({ moment: e.target.value })}
                placeholder={t('scene.moment.placeholder')}
              />
            </label>
          </div>
          <div className="field-row">
            <label className="field small">
              {t('scene.firstLine')}
              <input
                type="number"
                min={1}
                max={lines.length}
                value={form.start}
                onChange={(e) => set({ start: e.target.value })}
              />
            </label>
            <label className="field small">
              {t('scene.lastLine')}
              <input
                type="number"
                min={1}
                max={lines.length}
                value={form.end}
                onChange={(e) => set({ end: e.target.value })}
              />
            </label>
            <div className="scene-excerpts">
              {validLine(start) && (
                <p>
                  <span className="meta">{t('scene.line', { n: start })}</span>{' '}
                  {excerpt(lines[start - 1]) || <em>{t('scene.emptyLine')}</em>}
                </p>
              )}
              {validLine(end) && end !== start && (
                <p>
                  <span className="meta">{t('scene.line', { n: end })}</span>{' '}
                  {excerpt(lines[end - 1]) || <em>{t('scene.emptyLine')}</em>}
                </p>
              )}
            </div>
          </div>
          <label className="field">
            {t('scene.note')}
            <textarea
              rows={3}
              value={form.note}
              onChange={(e) => set({ note: e.target.value })}
              placeholder={t('scene.note.placeholder')}
            />
          </label>
          {!scene && <p className="hint">{t('scene.tip')}</p>}
          {outside && <p className="warn">{t('scene.outside')}</p>}
          {error && form.title.trim() !== '' && <p className="warn">{error}</p>}
          <div className="dialog-actions">
            {scene &&
              (confirmDelete ? (
                <span className="meta scene-delete">
                  {shots
                    ? t('scene.delete.confirmShots', { id: scene.id, count: shots })
                    : t('scene.delete.confirm', { id: scene.id })}
                  <button type="button" className="danger small" onClick={onDelete}>
                    {t('common.delete')}
                  </button>
                  <button type="button" className="ghost small" onClick={() => setConfirmDelete(false)}>
                    {t('common.no')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="ghost small scene-delete"
                  disabled={images > 0}
                  title={images > 0 ? t('scene.delete.hasImages', { count: images }) : t('scene.delete.title')}
                  onClick={() => setConfirmDelete(true)}
                >
                  {t('scene.delete')}
                </button>
              ))}
            <button type="button" className="ghost" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="primary" disabled={!!error}>
              {scene ? t('common.save') : t('scene.add')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
