import { useState } from 'react';
import type { Chapter, Scene } from '../types';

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
  const t = (line ?? '').replace(/\*/g, '').trim();
  return t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t;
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
    ? 'Donne un titre à la scène.'
    : !validLine(start) || !validLine(end)
      ? `Les lignes vont de 1 à ${lines.length}.`
      : start > end
        ? 'La première ligne doit venir avant la dernière.'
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
        aria-label={scene ? `Modifier la scène ${scene.id}` : 'Ajouter une scène'}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
        }}
      >
        <header>
          <h2>
            {scene ? 'Modifier la scène' : 'Nouvelle scène'} <span className="scene-id">{scene?.id ?? newId}</span>
          </h2>
          <span className="meta">{chapter.implicit ? 'Texte' : chapter.title}</span>
        </header>
        <form
          className="book-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="field">
            Titre
            <input
              autoFocus
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Ex. L'arrivée au hangar"
            />
          </label>
          <div className="field-row">
            <label className="field">
              Lieu
              <input
                value={form.place}
                onChange={(e) => set({ place: e.target.value })}
                placeholder="Ex. Hangar n°10, base 4A-7"
              />
            </label>
            <label className="field">
              Moment
              <input
                value={form.moment}
                onChange={(e) => set({ moment: e.target.value })}
                placeholder="Ex. Jour, 13h47"
              />
            </label>
          </div>
          <div className="field-row">
            <label className="field small">
              Première ligne
              <input
                type="number"
                min={1}
                max={lines.length}
                value={form.start}
                onChange={(e) => set({ start: e.target.value })}
              />
            </label>
            <label className="field small">
              Dernière ligne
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
                  <span className="meta">l. {start}</span> {excerpt(lines[start - 1]) || <em>ligne vide</em>}
                </p>
              )}
              {validLine(end) && end !== start && (
                <p>
                  <span className="meta">l. {end}</span> {excerpt(lines[end - 1]) || <em>ligne vide</em>}
                </p>
              )}
            </div>
          </div>
          <label className="field">
            Note
            <textarea
              rows={3}
              value={form.note}
              onChange={(e) => set({ note: e.target.value })}
              placeholder="Intention, ambiance, idées de réalisation…"
            />
          </label>
          {!scene && (
            <p className="hint">
              Astuce : sélectionner un passage dans le texte avant « + Ajouter une scène » remplit ces lignes. Les plans
              de la scène s'ajoutent ensuite dans le storyboard.
            </p>
          )}
          {outside && <p className="warn">Ces lignes sont en dehors de ce chapitre.</p>}
          {error && form.title.trim() !== '' && <p className="warn">{error}</p>}
          <div className="dialog-actions">
            {scene &&
              (confirmDelete ? (
                <span className="meta scene-delete">
                  Supprimer {scene.id}
                  {shots ? ` et ses ${shots} plan${shots > 1 ? 's' : ''}` : ''} ?
                  <button type="button" className="danger small" onClick={onDelete}>
                    Supprimer
                  </button>
                  <button type="button" className="ghost small" onClick={() => setConfirmDelete(false)}>
                    Non
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="ghost small scene-delete"
                  disabled={images > 0}
                  title={
                    images > 0
                      ? `Cette scène a ${images} image${images > 1 ? 's' : ''} : supprime-les d'abord dans le storyboard.`
                      : 'Retire la scène du découpage (le texte ne change pas)'
                  }
                  onClick={() => setConfirmDelete(true)}
                >
                  Supprimer la scène
                </button>
              ))}
            <button type="button" className="ghost" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="primary" disabled={!!error}>
              {scene ? 'Enregistrer' : 'Ajouter la scène'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
