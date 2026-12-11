// Erreurs de l'interface (standard « Erreurs et logs ») : le message affiché dit ce qui s'est passé et quoi faire ;
// le détail technique reste disponible avec « Copier les détails », et le journal de Lantern note les erreurs non
// prévues (celles du serveur y sont déjà, celles de la fenêtre y sont envoyées par /api/log).

import { formatDate, t } from './i18n';

type Failure = { message: string; details: string; at: number };

// Dernières requêtes refusées : le bandeau d'erreur retrouve le détail de son message (souvent précédé d'un contexte,
// par exemple « Ajout du chapitre impossible : … »).
const failures: Failure[] = [];

export function noteFailure(message: string, details: string) {
  failures.push({ message, details, at: Date.now() });
  if (failures.length > 10) failures.shift();
}

/** Détail technique pour un message affiché : celui de la requête refusée qu'il cite, sinon le message lui-même. */
export function detailsFor(text: string): string {
  const found = [...failures].reverse().find((f) => f.message && text.includes(f.message));
  const when = formatDate(found?.at || Date.now());
  return [`Lantern · ${when}`, text, found?.details].filter(Boolean).join('\n');
}

/** Copie un texte dans le presse-papiers ; renvoie false si la copie a été refusée. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Ouvre le journal de Lantern (Bloc-notes, ou le dossier logs s'il n'existe pas encore). */
export async function openLog(): Promise<void> {
  const res = await fetch('/api/log/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = data.error || t('errors.logNotOpened');
    noteFailure(message, data.details || '');
    throw new Error(message);
  }
}

// Envoi au journal : au plus une fois la même erreur, jamais en boucle si le serveur ne répond plus.
const sent = new Set<string>();
export function logToJournal(message: string, detail = '', level: 'erreur' | 'avertissement' = 'erreur') {
  const key = `${message}|${detail}`.slice(0, 500);
  if (sent.has(key) || sent.size > 50) return;
  sent.add(key);
  fetch('/api/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level, message, detail }),
  }).catch(() => {});
}

const describe = (value: unknown): [string, string] => {
  if (value instanceof Error) {
    const head = `${value.name}: ${value.message}`;
    const stack = value.stack || '';
    return [head, stack.startsWith(head) ? stack.slice(head.length).trim() : stack];
  }
  if (typeof value === 'string') return [value, ''];
  try {
    return [JSON.stringify(value), ''];
  } catch {
    return [String(value), ''];
  }
};

/** Erreurs non prévues de la fenêtre (scripts, promesses rejetées sans traitement) : notées dans le journal. */
export function captureWindowErrors() {
  window.addEventListener('error', (event) => {
    // Image ou fichier introuvable : pas une erreur de Lantern.
    if (!(event instanceof ErrorEvent)) return;
    const [message, stack] = describe(event.error ?? event.message);
    logToJournal(message, stack || `${event.filename}:${event.lineno}:${event.colno}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const [message, stack] = describe(event.reason);
    logToJournal(t('log.unhandledRejection', { error: message }), stack, 'avertissement');
  });
}
