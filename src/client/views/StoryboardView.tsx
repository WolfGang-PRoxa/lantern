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
  onGoToLine: (line: number, text?: string) => void;
  onError: (msg: string) => void;
}) {
  const [note, setNote] = useState(shot.note);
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

  const setStatus = (file: string, status: ImageStatus) =>
    update({
      images: shot.images.map((im) =>
        im.file === file ? { ...im, status } : status === 'favorite' && im.status === 'favorite' ? { ...im, status: 'gardee' } : im,
      ),
    });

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
          <figure key={im.file} className={`img ${im.status}`}>
            <a href={mediaUrl(slug, im.file)} target="_blank" rel="noreferrer">
              <img src={mediaUrl(slug, im.file)} alt={`Plan ${shot.number}`} loading="lazy" />
            </a>
            <figcaption>
              <button title="Favorite" className={im.status === 'favorite' ? 'on' : ''} onClick={() => setStatus(im.file, 'favorite')}>★</button>
              <button title="Garder" className={im.status === 'gardee' ? 'on' : ''} onClick={() => setStatus(im.file, 'gardee')}>✓</button>
              <button title="Rejeter" className={im.status === 'rejetee' ? 'on' : ''} onClick={() => setStatus(im.file, 'rejetee')}>✕</button>
              <span className="status">{STATUS_LABEL[im.status]}</span>
            </figcaption>
          </figure>
        ))}
        <label className="drop">
          <input type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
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

export default function StoryboardView({ slug, board, bible, lines, onChange, onBoardReplaced, onGoToLine, onError }: Props) {
  const [showRejected, setShowRejected] = useState(false);

  // Passages cités qui n'existent plus dans le texte (sans doute déjà corrigés).
  const missing = useMemo(() => {
    const set = new Set<string>();
    for (const r of board.remarks) for (const part of parseLinks(r)) if (typeof part !== 'string' && !locate(lines, part.line, part.text)) set.add(`${part.line}|${part.text}`);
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
  const withFav = board.scenes.reduce((n, s) => n + s.shots.filter((p) => p.images.some((im) => im.status === 'favorite')).length, 0);

  return (
    <div className="storyboard">
      <div className="board-toolbar">
        <span>
          {board.scenes.length} scènes · {total} plans · {withFav} avec une image favorite
        </span>
        <label className="toggle">
          <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> Afficher les images rejetées
        </label>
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
              Liens en pointillés gris : {missing.size} passage{missing.size > 1 ? 's' : ''} introuvable{missing.size > 1 ? 's' : ''} dans le texte actuel, sans doute déjà
              corrigé{missing.size > 1 ? 's' : ''}.
            </p>
          )}
        </details>
      )}

      {board.scenes.map((scene) => (
        <section key={scene.id} className="board-scene">
          <h2>
            <span className="scene-id">{scene.id}</span> {scene.title}
            <span className="meta">
              {scene.place} · {scene.moment} · l. {scene.lines[0]}-{scene.lines[1]}
            </span>
          </h2>
          {scene.note && <p className="hint">{scene.note}</p>}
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
