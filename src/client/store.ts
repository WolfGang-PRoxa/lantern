// Préférences de l'interface (réglages du mode lecture, position de lecture, onglet ouvert, brouillons…),
// gardées sur ce PC par le serveur Lantern, dans le dossier des paramètres.
// Le stockage du navigateur ne suffit pas : l'application de bureau change de port à chaque lancement,
// et le navigateur range ses données par adresse. Il sert seulement de copie de secours.

import { registerFlush } from './autosave';

const values = new Map<string, string>();
const changed = new Map<string, string | null>();
let timer: number | undefined;

const local = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Stockage du navigateur indisponible : le serveur garde la valeur.
    }
  },
};

function flush(keepalive = false): Promise<void> {
  window.clearTimeout(timer);
  timer = undefined;
  if (!changed.size) return Promise.resolve();
  const set: Record<string, string> = {};
  const remove: string[] = [];
  for (const [k, v] of changed) {
    if (v == null) remove.push(k);
    else set[k] = v;
  }
  changed.clear();
  return fetch('/api/prefs', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ set, remove }),
    keepalive,
  }).then(
    () => {},
    () => {
      // Serveur injoignable : on réessaiera au prochain changement.
      for (const k of remove) if (!changed.has(k)) changed.set(k, null);
      for (const [k, v] of Object.entries(set)) if (!changed.has(k)) changed.set(k, v);
    },
  );
}

function queue(key: string, value: string | null) {
  changed.set(key, value);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => flush(), 400);
}

export const store = {
  getItem(key: string): string | null {
    return values.has(key) ? values.get(key)! : null;
  },
  setItem(key: string, value: string) {
    if (values.get(key) === value) return;
    values.set(key, value);
    local.set(key, value);
    queue(key, value);
  },
  removeItem(key: string) {
    if (!values.has(key)) return;
    values.delete(key);
    local.set(key, null);
    queue(key, null);
  },
};

// À appeler avant d'afficher l'interface. Les valeurs du serveur priment ; celles que seul le navigateur
// connaît (versions précédentes de Lantern) sont reprises et envoyées au serveur.
export async function loadStore() {
  let server: Record<string, string> | null = null;
  try {
    const res = await fetch('/api/prefs');
    if (res.ok) server = await res.json();
  } catch {
    server = null;
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('lantern.') && !(server && key in server)) {
        const value = local.get(key);
        if (value != null) {
          values.set(key, value);
          if (server) changed.set(key, value);
        }
      }
    }
  } catch {
    // Pas de stockage navigateur.
  }
  for (const [k, v] of Object.entries(server ?? {})) {
    values.set(k, v);
    local.set(k, v);
  }
  flush();
  registerFlush(() => flush());
  window.addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
  });
}
