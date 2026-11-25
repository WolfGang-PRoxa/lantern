import { Fragment, useMemo, useState } from 'react';
import { api, mediaUrl } from '../api';
import { resolvePrompt, unresolvedTokens } from '../prompts';
import { locate, parseLinks } from '../search';
import type { BibleEntry, ImageStatus, Scene, Shot, Storyboard } from '../types';

type Props = {
  slug: string;
  board: Storyboard;
  bible: BibleEntry[];
  onChange: (b: Storyboard) => void;
  onBoardReplaced: (b: Storyboard) => void;
  onDeleteImage: (shotId: string, file: string) => Promise<void>;
  lines: string[];
  onGoToLine: (line: number, text?: string) => void;
  onError: (msg: string) => void;
};

const STATUS_LABEL: Record<ImageStatus, string> = {
  'a-trier': 'À trier',
  gardee: 'Gardée',
  favorite: 'Favorite',
  rejetee: 'Rejetée',
};

function CopyButton({ text, label = 'Copier le prompt' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="ghost small"
      disabled={!text}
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

function ShotCard({
  slug,
  scene,
  shot,
  bible,
  showRejected,
  update,
  onUploaded,
  onDelete,
  onGoToLine,
  onError,
}: {
  slug: string;
  scene: Scene;
  shot: Shot;
  bible: BibleEntry[];
  showRejected: boolean;
  update: (patch: Partial<Shot>) => void;
  onUploaded: (b: Storyboard) => void;
  onDelete: (file: string) => Promise<void>;
  onGoToLine: (line: number, text?: string) => void;
  onError: (msg: string) => void;
}) {
  const [note, setNote] = useState(shot.note);
  // Image dont la suppression attend confirmation, et suppression en cours.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const resolved = resolvePrompt(shot.prompt, bible);
  const missing = unresolvedTokens(shot.prompt, bible);

  const upload = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    setUploading(list.length);
    for (const f of list) {
      try {
        onUploaded(await api.uploadImage(slug, shot.id, f));
      } catch (e) {
        onError((e as Error).message);
      }
      setUploading((n) => n - 1);
    }
  };

  // Un second clic sur le statut actif remet l'image « À trier » (une image rejetée peut ainsi revenir).
  const setStatus = (file: string, wanted: ImageStatus) => {
    const status: ImageStatus = shot.images.find((im) => im.file === file)?.status === wanted ? 'a-trier' : wanted;
    update({
      images: shot.images.map((im) =>
        im.file === file
          ? { ...im, status }
          : status === 'favorite' && im.status === 'favorite'
            ? { ...im, status: 'gardee' }
            : im,
      ),
    });
  };

  const remove = async (file: string) => {
    setDeleting(file);
    await onDelete(file);
    setDeleting(null);
    setConfirming(null);
  };

  const visible = shot.images.filter((im) => showRejected || im.status !== 'rejetee');
  const rejected = shot.images.length - shot.images.filter((im) => im.status !== 'rejetee').length;

  return (
    <article
      className={dragOver ? 'shot-card drag' : 'shot-card'}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        upload(e.dataTransfer.files);
      }}
    >
      <header>
        <span className="shot-num">Plan {shot.number}</span>
        <span className="meta">{shot.framing}</span>
        {shot.textLines && (
          <button className="link" onClick={() => onGoToLine(shot.textLines![0])} title="Voir dans le texte">
            l. {shot.textLines[0]}
            {shot.textLines[1] !== shot.textLines[0] ? `-${shot.textLines[1]}` : ''}
          </button>
        )}
        {!shot.textLines && (
          <button className="link" onClick={() => onGoToLine(scene.lines[0])} title="Voir la scène dans le texte">
            texte
          </button>
        )}
      </header>
      <p className="desc">{shot.description}</p>

      <div className="images">
        {visible.map((im) => (
          <figure key={im.file} className={`img ${im.status}${confirming === im.file ? ' confirming' : ''}`}>
            <a href={mediaUrl(slug, im.file)} target="_blank" rel="noreferrer">
              <img src={mediaUrl(slug, im.file)} alt={`Plan ${shot.number}`} loading="lazy" />
            </a>
            {confirming === im.file ? (
              <figcaption className="confirm">
                <span>{deleting === im.file ? 'Suppression…' : 'Supprimer définitivement ?'}</span>
                <button className="danger" disabled={deleting === im.file} onClick={() => remove(im.file)}>
                  Supprimer
                </button>
                <button className="cancel" disabled={deleting === im.file} onClick={() => setConfirming(null)}>
                  Annuler
                </button>
              </figcaption>
            ) : (
              <figcaption>
                <button
                  title="Favorite"
                  className={im.status === 'favorite' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'favorite')}
                >
                  ★
                </button>
                <button
                  title="Garder"
                  className={im.status === 'gardee' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'gardee')}
                >
                  ✓
                </button>
                <button
                  title={
                    im.status === 'rejetee' ? 'Ne plus rejeter (remettre à trier)' : 'Rejeter (masquée, mais gardée)'
                  }
                  className={im.status === 'rejetee' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'rejetee')}
                >
                  ✕
                </button>
                <span className="status">{STATUS_LABEL[im.status]}</span>
                <button
                  title="Supprimer définitivement l'image"
                  className="trash"
                  onClick={() => setConfirming(im.file)}
                >
                  🗑
                </button>
              </figcaption>
            )}
          </figure>
        ))}
        <label className="drop">
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => e.target.files && upload(e.target.files)}
          />
          {uploading > 0 ? `Ajout… (${uploading})` : 'Glisse tes images ici ou clique'}
        </label>
      </div>
      {!showRejected && rejected > 0 && <p className="meta">{rejected} image(s) rejetée(s) masquée(s)</p>}

      <div className="prompt-row">
        <CopyButton text={resolved} />
        {shot.prompt && (
          <button className="ghost small" onClick={() => setShowPrompt((v) => !v)}>
            {showPrompt ? 'Masquer' : 'Voir le prompt'}
          </button>
        )}
        {missing.length > 0 && <span className="warn">Jeton sans fiche : {missing.join(', ')}</span>}
      </div>
      {showPrompt && <pre className="prompt">{resolved}</pre>}

      <textarea
        className="note"
        placeholder="Notes de réalisation (cadrage, mouvement de caméra, durée…)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => note !== shot.note && update({ note })}
      />
    </article>
  );
}

export default function StoryboardView({
  slug,
  board,
  bible,
  lines,
  onChange,
  onBoardReplaced,
  onDeleteImage,
  onGoToLine,
  onError,
}: Props) {
  const [showRejected, setShowRejected] = useState(false);
  const [purge, setPurge] = useState<'idle' | 'confirm' | 'busy'>('idle');

  // Passages cités qui n'existent plus dans le texte (sans doute déjà corrigés).
  const missing = useMemo(() => {
    const set = new Set<string>();
    for (const r of board.remarks)
      for (const part of parseLinks(r))
        if (typeof part !== 'string' && !locate(lines, part.line, part.text)) set.add(`${part.line}|${part.text}`);
    return set;
  }, [board.remarks, lines]);

  const updateShot = (sceneId: string, shotId: string, patch: Partial<Shot>) =>
    onChange({
      ...board,
      scenes: board.scenes.map((s) =>
        s.id !== sceneId ? s : { ...s, shots: s.shots.map((p) => (p.id === shotId ? { ...p, ...patch } : p)) },
      ),
    });

  const total = board.scenes.reduce((n, s) => n + s.shots.length, 0);
  const withFav = board.scenes.reduce(
    (n, s) => n + s.shots.filter((p) => p.images.some((im) => im.status === 'favorite')).length,
    0,
  );
  const rejected = board.scenes.flatMap((s) =>
    s.shots.flatMap((p) =>
      p.images.filter((im) => im.status === 'rejetee').map((im) => ({ shot: p.id, file: im.file })),
    ),
  );

  // Supprime définitivement toutes les images rejetées, une par une.
  const purgeRejected = async () => {
    setPurge('busy');
    for (const im of rejected) await onDeleteImage(im.shot, im.file);
    setPurge('idle');
  };

  return (
    <div className="storyboard">
      <div className="board-toolbar">
        <span>
          {board.scenes.length} scènes · {total} plans · {withFav} avec une image favorite
        </span>
        <label className="toggle">
          <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> Afficher
          les images rejetées
        </label>
        {rejected.length > 0 &&
          (purge === 'idle' ? (
            <button
              className="ghost small"
              onClick={() => setPurge('confirm')}
              title="Efface les fichiers des images rejetées (les autres images ne bougent pas)"
            >
              Supprimer les images rejetées ({rejected.length})
            </button>
          ) : (
            <span className="purge-confirm">
              {purge === 'busy'
                ? 'Suppression…'
                : `Supprimer définitivement ${rejected.length > 1 ? `les ${rejected.length} images rejetées` : "l'image rejetée"} ?`}
              <button className="danger small" disabled={purge === 'busy'} onClick={purgeRejected}>
                Supprimer
              </button>
              <button className="ghost small" disabled={purge === 'busy'} onClick={() => setPurge('idle')}>
                Annuler
              </button>
            </span>
          ))}
      </div>

      {board.remarks.length > 0 && (
        <details className="remarks">
          <summary>Points relevés dans le texte ({board.remarks.length})</summary>
          <ul>
            {board.remarks.map((r, i) => (
              <li key={i}>
                {parseLinks(r).map((part, j) =>
                  typeof part === 'string' ? (
                    <Fragment key={j}>{part}</Fragment>
                  ) : (
                    <button
                      key={j}
                      className={missing.has(`${part.line}|${part.text}`) ? 'text-link missing' : 'text-link'}
                      onClick={() => onGoToLine(part.line, part.text)}
                      title={
                        missing.has(`${part.line}|${part.text}`)
                          ? `Passage introuvable dans le texte actuel (sans doute déjà corrigé) : ouvre la ligne ${part.line}`
                          : `Voir dans le texte (ligne ${part.line})`
                      }
                    >
                      {part.label}
                    </button>
                  ),
                )}
              </li>
            ))}
          </ul>
          {missing.size > 0 && (
            <p className="remarks-missing">
              Liens en pointillés gris : {missing.size} passage{missing.size > 1 ? 's' : ''} introuvable
              {missing.size > 1 ? 's' : ''} dans le texte actuel, sans doute déjà corrigé{missing.size > 1 ? 's' : ''}.
            </p>
          )}
        </details>
      )}

      {board.scenes.map((scene) => (
        <section key={scene.id} className="board-scene">
          <h2>
            <span className="scene-id">{scene.id}</span> {scene.title}
            <span className="meta">
              {[scene.place, scene.moment, `l. ${scene.lines[0]}-${scene.lines[1]}`].filter(Boolean).join(' · ')}
            </span>
          </h2>
          {scene.note && <p className="hint">{scene.note}</p>}
          {scene.shots.length === 0 && (
            <p className="hint">Pas encore de plan dans cette scène (ajoutée depuis Édition).</p>
          )}
          <div className="shots-grid">
            {scene.shots.map((shot) => (
              <ShotCard
                key={shot.id}
                slug={slug}
                scene={scene}
                shot={shot}
                bible={bible}
                showRejected={showRejected}
                update={(patch) => updateShot(scene.id, shot.id, patch)}
                onUploaded={onBoardReplaced}
                onDelete={(file) => onDeleteImage(shot.id, file)}
                onGoToLine={onGoToLine}
                onError={onError}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
