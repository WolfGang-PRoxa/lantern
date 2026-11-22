import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { GitFile, GitStatus } from '../types';

// onPush : l'envoi part en arrière-plan (la fenêtre se ferme aussitôt, Lantern reste utilisable).
type Props = {
  onClose: () => void;
  onStatus: (s: GitStatus) => void;
  onPush: (message: string, paths: string[]) => void;
};

// Nom lisible d'un fichier du dépôt, pour proposer un message de commit.
function describe(path: string): string {
  const parts = path.split('/');
  if (parts[0] === 'books' && parts.length > 2) {
    const rest = parts.slice(2).join('/');
    if (rest === 'storyboard.json') return 'storyboard';
    if (rest.startsWith('bible/')) return 'bible';
    if (rest.startsWith('images/')) return 'images';
    if (rest === 'book.json' || rest === 'LICENSE.md') return 'licence';
    if (rest.endsWith('.txt')) return 'texte du roman';
  }
  return 'livre';
}

export function suggestMessage(files: GitFile[]): string {
  const topics = [...new Set(files.map((f) => describe(f.path)))];
  if (!topics.length) return '';
  const text = topics.join(', ');
  return `Mise à jour : ${text}`;
}

export default function GitDialog({ onClose, onStatus, onPush }: Props) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [touchedMessage, setTouchedMessage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  const refresh = async () => {
    try {
      const s = await api.gitStatus();
      setStatus(s);
      onStatus(s);
      if (s.available) setSelected(new Set(s.files.map((f) => f.path)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const files = useMemo(() => (status?.available ? status.files : []), [status]);
  const chosen = useMemo(() => files.filter((f) => selected.has(f.path)), [files, selected]);

  // Message proposé : ce qui a changé dans les fichiers choisis (chapitres retouchés, notes, tri des images…),
  // calculé par Lantern en comparant au dernier commit. En attendant (ou en cas d'échec), un message simple.
  useEffect(() => {
    if (touchedMessage) return;
    setMessage(suggestMessage(chosen));
    if (!chosen.length) return;
    let stale = false;
    api
      .gitSummary(chosen.map((f) => f.path))
      .then((s) => !stale && s.subject && setMessage(s.body ? `${s.subject}\n\n${s.body}` : s.subject))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [chosen, touchedMessage]);

  const toggle = (path: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const push = () =>
    onPush(
      message.trim(),
      chosen.map((f) => f.path),
    );

  const saveIdentity = async () => {
    setBusy(true);
    setError('');
    try {
      await api.gitIdentity({ name, email });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ahead = status?.available ? status.ahead : 0;
  const canPush = !busy && (chosen.length ? message.trim().length > 0 : ahead > 0);

  let body;
  if (!status) {
    body = <p className="hint">Lecture de l'état du dépôt…</p>;
  } else if (!status.available) {
    body =
      status.reason === 'no-git' ? (
        <p className="hint">
          Git n'est pas installé sur ce PC. Installe{' '}
          <a href="https://git-scm.com/download/win" target="_blank" rel="noreferrer">
            Git pour Windows
          </a>
          , puis relance Lantern.
        </p>
      ) : (
        <p className="hint">
          Ce dossier Lantern n'est pas un dépôt Git (il a sans doute été téléchargé en ZIP). Pour pouvoir envoyer les
          modifications, il faut utiliser une copie clonée du dépôt avec Git.
        </p>
      );
  } else if (!status.identity) {
    body = (
      <>
        <p className="hint">
          Git ne sait pas encore à quel nom signer les commits. Ces informations sont enregistrées dans le dépôt, sur ce
          PC.
        </p>
        <div className="field-row">
          <label className="field">
            Nom
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom Nom" />
          </label>
          <label className="field">
            E-mail (celui du compte GitHub)
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nom@exemple.fr" type="email" />
          </label>
        </div>
        <div className="dialog-actions">
          <button className="primary" onClick={saveIdentity} disabled={busy || !name.trim() || !email.trim()}>
            Enregistrer
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {status.blocked && (
          <p className="warn">
            Le dépôt contient des conflits non résolus : il faut les régler avec Git avant d'envoyer.
          </p>
        )}
        {files.length ? (
          <>
            <ul className="git-files">
              {files.map((f) => (
                <li key={f.path}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(f.path)}
                      onChange={() => toggle(f.path)}
                      disabled={busy}
                    />
                    <span className={`git-code c-${f.code === '?' ? 'new' : f.code}`}>{f.label}</span>
                    <span className="git-path">{f.path}</span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="field">
              Message du commit
              <textarea
                className="commit-message"
                value={message}
                rows={Math.min(8, Math.max(2, message.split('\n').length))}
                onChange={(e) => {
                  setTouchedMessage(true);
                  setMessage(e.target.value);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canPush && push()}
                disabled={busy}
                title="Ctrl+Entrée : Commit et push"
              />
            </label>
          </>
        ) : (
          <p className="hint">Aucune donnée de livre modifiée depuis le dernier commit.</p>
        )}
        {ahead > 0 && (
          <p className="hint">
            {ahead} commit{ahead > 1 ? 's' : ''} déjà enregistré{ahead > 1 ? 's' : ''} sur ce PC attend
            {ahead > 1 ? 'ent' : ''} d'être envoyé{ahead > 1 ? 's' : ''}.
          </p>
        )}
        <p className="hint">
          Seules les données des livres (texte, bible, storyboard, licence) sont envoyées, jamais le code de Lantern.
          Les images déposées restent sur ce PC. Le texte modifié dans Édition est enregistré automatiquement et
          apparaît ici.
          {status.ignored > 0 &&
            ` ${status.ignored} fichier${status.ignored > 1 ? 's' : ''} hors des livres modifié${status.ignored > 1 ? 's' : ''} sur ce PC ${status.ignored > 1 ? 'sont ignorés' : 'est ignoré'}.`}
        </p>
        <div className="dialog-actions">
          <span className="meta">
            {status.branch ? `Branche ${status.branch}` : 'Aucune branche'}
            {status.remote ? ` · ${status.remote}` : ''}
          </span>
          <button className="primary" onClick={push} disabled={!canPush || !!status.blocked || !status.branch}>
            {busy ? 'Envoi…' : chosen.length ? 'Commit et push' : 'Push'}
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="dialog-backdrop" onClick={() => !busy && onClose()}>
      <div className="dialog" role="dialog" aria-label="Commit et push" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Envoyer les modifications</h2>
          <button className="ghost small" onClick={onClose} disabled={busy}>
            Fermer
          </button>
        </header>
        {error && (
          <p className="git-error" role="alert">
            {error}
          </p>
        )}
        {body}
      </div>
    </div>
  );
}
