import { Fragment, useMemo, useState } from 'react';
import { api, mediaUrl } from '../api';
import { resolvePrompt, unresolvedTokens } from '../prompts';
import { locate, parseLinks } from '../search';
import type { BibleEntry, ImageStatus, Scene, Shot, Storyboard } from '../types';
import { t } from '../i18n';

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

// Libellés des statuts d'image : clés des dictionnaires.
const STATUS_LABEL: Record<ImageStatus, string> = {
  'a-trier': 'storyboard.status.toSort',
  gardee: 'storyboard.status.kept',
  favorite: 'storyboard.status.favourite',
  rejetee: 'storyboard.status.rejected',
};

function CopyButton({ text, label = t('storyboard.copyPrompt') }: { text: string; label?: string }) {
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
      {done ? t('bible.copied') : label}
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
        <span className="shot-num">{t('storyboard.shot', { n: shot.number })}</span>
        <span className="meta">{shot.framing}</span>
        {shot.textLines && (
          <button className="link" onClick={() => onGoToLine(shot.textLines![0])} title={t('storyboard.seeInText')}>
            {t('scene.line', { n: shot.textLines[0] })}
            {shot.textLines[1] !== shot.textLines[0] ? `-${shot.textLines[1]}` : ''}
          </button>
        )}
        {!shot.textLines && (
          <button className="link" onClick={() => onGoToLine(scene.lines[0])} title={t('storyboard.seeSceneInText')}>
            {t('storyboard.text')}
          </button>
        )}
      </header>
      <p className="desc">{shot.description}</p>

      <div className="images">
        {visible.map((im) => (
          <figure key={im.file} className={`img ${im.status}${confirming === im.file ? ' confirming' : ''}`}>
            <a href={mediaUrl(slug, im.file)} target="_blank" rel="noreferrer">
              <img src={mediaUrl(slug, im.file)} alt={t('storyboard.shot', { n: shot.number })} loading="lazy" />
            </a>
            {confirming === im.file ? (
              <figcaption className="confirm">
                <span>{deleting === im.file ? t('common.deleting') : t('storyboard.image.deleteConfirm')}</span>
                <button className="danger" disabled={deleting === im.file} onClick={() => remove(im.file)}>
                  {t('common.delete')}
                </button>
                <button className="cancel" disabled={deleting === im.file} onClick={() => setConfirming(null)}>
                  {t('common.cancel')}
                </button>
              </figcaption>
            ) : (
              <figcaption>
                <button
                  title={t('storyboard.status.favourite')}
                  className={im.status === 'favorite' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'favorite')}
                >
                  ★
                </button>
                <button
                  title={t('storyboard.keep')}
                  className={im.status === 'gardee' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'gardee')}
                >
                  ✓
                </button>
                <button
                  title={im.status === 'rejetee' ? t('storyboard.unreject') : t('storyboard.reject')}
                  className={im.status === 'rejetee' ? 'on' : ''}
                  onClick={() => setStatus(im.file, 'rejetee')}
                >
                  ✕
                </button>
                <span className="status">{t(STATUS_LABEL[im.status])}</span>
                <button title={t('storyboard.image.delete')} className="trash" onClick={() => setConfirming(im.file)}>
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
          {uploading > 0 ? t('storyboard.uploading', { n: uploading }) : t('storyboard.drop')}
        </label>
      </div>
      {!showRejected && rejected > 0 && <p className="meta">{t('storyboard.rejectedHidden', { count: rejected })}</p>}

      <div className="prompt-row">
        <CopyButton text={resolved} />
        {shot.prompt && (
          <button className="ghost small" onClick={() => setShowPrompt((v) => !v)}>
            {showPrompt ? t('common.hide') : t('storyboard.showPrompt')}
          </button>
        )}
        {missing.length > 0 && (
          <span className="warn">{t('storyboard.missingToken', { tokens: missing.join(', ') })}</span>
        )}
      </div>
      {showPrompt && <pre className="prompt">{resolved}</pre>}

      <textarea
        className="note"
        placeholder={t('storyboard.note.placeholder')}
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
          {t('storyboard.summary.scenes', { count: board.scenes.length })} ·{' '}
          {t('storyboard.summary.shots', { count: total })} · {t('storyboard.summary.favourites', { count: withFav })}
        </span>
        <label className="toggle">
          <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} />{' '}
          {t('storyboard.showRejected')}
        </label>
        {rejected.length > 0 &&
          (purge === 'idle' ? (
            <button className="ghost small" onClick={() => setPurge('confirm')} title={t('storyboard.purge.title')}>
              {t('storyboard.purge', { n: rejected.length })}
            </button>
          ) : (
            <span className="purge-confirm">
              {purge === 'busy' ? t('common.deleting') : t('storyboard.purge.confirm', { count: rejected.length })}
              <button className="danger small" disabled={purge === 'busy'} onClick={purgeRejected}>
                {t('common.delete')}
              </button>
              <button className="ghost small" disabled={purge === 'busy'} onClick={() => setPurge('idle')}>
                {t('common.cancel')}
              </button>
            </span>
          ))}
      </div>

      {board.remarks.length > 0 && (
        <details className="remarks">
          <summary>{t('storyboard.remarks', { n: board.remarks.length })}</summary>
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
                          ? t('storyboard.remark.missing', { line: part.line })
                          : t('storyboard.remark.see', { line: part.line })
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
            <p className="remarks-missing">{t('storyboard.remarks.missing', { count: missing.size })}</p>
          )}
        </details>
      )}

      {board.scenes.map((scene) => (
        <section key={scene.id} className="board-scene">
          <h2>
            <span className="scene-id">{scene.id}</span> {scene.title}
            <span className="meta">
              {[scene.place, scene.moment, t('scene.line', { n: `${scene.lines[0]}-${scene.lines[1]}` })]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </h2>
          {scene.note && <p className="hint">{scene.note}</p>}
          {scene.shots.length === 0 && <p className="hint">{t('storyboard.noShots')}</p>}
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
