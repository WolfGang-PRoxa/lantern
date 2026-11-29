// Client du service de synchronisation de Lantern (Cloudflare Worker, voir cloudflare/src/index.ts).
// LANTERN_SYNC_URL : autre adresse du service (essais avec « wrangler dev »).

export const SERVICE_URL = (process.env.LANTERN_SYNC_URL || 'https://lantern.romainpiau.dev').replace(/\/+$/, '');
const TIMEOUT = 60_000;

/** Erreur du service : reason = 'offline' | 'signin' | 'blocked' | 'conflict' | 'quota' | 'too-big' | 'error'. */
export class ServiceError extends Error {
  constructor(reason, message, extra = {}) {
    super(message);
    this.reason = reason;
    Object.assign(this, extra);
  }
}

const REASONS = { connexion: 'signin', bloque: 'blocked', conflit: 'conflict', quota: 'quota', taille: 'too-big' };

/**
 * Client lié à une clé de PC (jeton). `fetchImpl` : pour les essais.
 * Toutes les méthodes lèvent ServiceError en cas d'échec.
 */
export function createClient({ jeton = null, base = SERVICE_URL, fetchImpl = globalThis.fetch } = {}) {
  async function call(method, route, { body, headers = {}, raw = false, timeout = TIMEOUT } = {}) {
    let res;
    try {
      res = await fetchImpl(`${base}${route}`, {
        method,
        headers: {
          'User-Agent': 'Lantern',
          ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
          ...headers,
        },
        body,
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      throw new ServiceError('offline', 'Le service de synchronisation ne répond pas (connexion Internet ?).');
    }
    if (res.ok) return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
    const data = await res.json().catch(() => ({}));
    const reason = REASONS[data.code] || (res.status >= 500 ? 'offline' : 'error');
    throw new ServiceError(reason, data.erreur || `Erreur du service de synchronisation (${res.status}).`, {
      status: res.status,
      current: data.actuelle,
    });
  }
  const json = (method, route, data) =>
    call(method, route, { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } });
  const q = (params) => new URLSearchParams(params).toString();

  return {
    base,
    signInUrl: ({ port, nonce, appareil, choose = false }) =>
      `${base}/v1/connexion?${q({ port: String(port), nonce, appareil, ...(choose ? { choisir: '1' } : {}) })}`,
    exchange: (code, nonce) => json('POST', '/v1/connexion/echange', { code, nonce }),
    account: () => call('GET', '/v1/compte'),
    signOut: () => call('POST', '/v1/deconnexion'),
    removeDevice: (id) => call('DELETE', `/v1/appareils/${encodeURIComponent(id)}`),
    changes: (since) => call('GET', `/v1/changements?${q({ depuis: String(since) })}`),
    download: (hash) => call('GET', `/v1/contenus/${hash}`, { raw: true, timeout: 5 * TIMEOUT }),
    put: (chemin, base_, hash, buffer) =>
      call('PUT', `/v1/fichiers?${q({ chemin, base: base_ || '', empreinte: hash })}`, {
        body: buffer,
        headers: { 'Content-Type': 'application/octet-stream' },
        timeout: 5 * TIMEOUT,
      }),
    remove: (chemin, base_) => call('DELETE', `/v1/fichiers?${q({ chemin, base: base_ })}`),
    trash: () => call('GET', '/v1/corbeille'),
    restore: (chemin) => json('POST', '/v1/corbeille', { chemin }),
  };
}
