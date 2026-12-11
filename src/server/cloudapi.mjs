// Client du service de synchronisation de Lantern (Cloudflare Worker, voir cloudflare/src/index.ts).
// Service 1.1.0 ou plus récent pour la connexion avec Google et les comptes liés.
// LANTERN_SYNC_URL : autre adresse du service (essais avec « wrangler dev »).

import i18n from './i18n.cjs';

const { t } = i18n;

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
      throw new ServiceError('offline', t('cloud.error.offline'));
    }
    if (res.ok) return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
    const data = await res.json().catch(() => ({}));
    const reason = REASONS[data.code] || (res.status >= 500 ? 'offline' : 'error');
    // Les messages du service sont en français : dans une autre langue, Lantern donne le sien pour chaque cas connu.
    const known = reason !== 'error' && reason !== 'offline';
    const message =
      i18n.language() === 'fr' && data.erreur
        ? data.erreur
        : known
          ? t(`cloud.error.${reason}`)
          : t('cloud.error.other', { status: res.status });
    throw new ServiceError(reason, message, {
      status: res.status,
      current: data.actuelle,
    });
  }
  const json = (method, route, data) =>
    call(method, route, { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } });
  const q = (params) => new URLSearchParams(params).toString();

  return {
    base,
    signInUrl: ({ port, nonce, appareil, choose = false, fournisseur = 'github' }) =>
      `${base}/v1/auth/login?${q({ fournisseur, port: String(port), nonce, appareil, ...(choose ? { choisir: '1' } : {}) })}`,
    exchange: (code, nonce) => json('POST', '/v1/auth/exchange', { code, nonce }),
    account: () => call('GET', '/v1/account'),
    // « Ajouter un compte… » : { url } de la page de connexion qui rattache l'identité au compte de ce PC.
    link: ({ fournisseur, port, nonce, appareil }) =>
      json('POST', '/v1/auth/link', { fournisseur, port, nonce, appareil }),
    removeIdentity: (id) => call('DELETE', `/v1/identities/${encodeURIComponent(id)}`),
    signOut: () => call('POST', '/v1/auth/logout'),
    removeDevice: (id) => call('DELETE', `/v1/devices/${encodeURIComponent(id)}`),
    changes: (since) => call('GET', `/v1/changes?${q({ depuis: String(since) })}`),
    download: (hash) => call('GET', `/v1/blobs/${hash}`, { raw: true, timeout: 5 * TIMEOUT }),
    put: (chemin, base_, hash, buffer) =>
      call('PUT', `/v1/files?${q({ chemin, base: base_ || '', empreinte: hash })}`, {
        body: buffer,
        headers: { 'Content-Type': 'application/octet-stream' },
        timeout: 5 * TIMEOUT,
      }),
    remove: (chemin, base_) => call('DELETE', `/v1/files?${q({ chemin, base: base_ })}`),
    trash: () => call('GET', '/v1/trash'),
    restore: (chemin) => json('POST', '/v1/trash', { chemin }),
  };
}
