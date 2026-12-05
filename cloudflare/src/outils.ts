// Outils sans dépendance au Worker (testés avec node --test) : chemins des livres, empreintes, état signé de la connexion.

/** Chemin d'un fichier de livre, relatif au dossier des données : books/<livre>/… (séparateur « / »). */
export function cheminValide(chemin: unknown): chemin is string {
  if (typeof chemin !== 'string' || chemin.length > 400) return false;
  if (!/^books\/[^/]+\/./.test(chemin)) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\\\0-\x1f<>:"|?*]/.test(chemin)) return false;
  return chemin.split('/').every((p) => p !== '' && p !== '.' && p !== '..' && !p.endsWith(' ') && !p.endsWith('.'));
}

export const empreinteValide = (e: unknown): e is string => typeof e === 'string' && /^[0-9a-f]{64}$/.test(e);

export const hex = (octets: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(octets)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(donnees: ArrayBuffer | Uint8Array | string): Promise<string> {
  const brut = typeof donnees === 'string' ? new TextEncoder().encode(donnees) : donnees;
  return hex(await crypto.subtle.digest('SHA-256', brut));
}

export function base64url(octets: Uint8Array): string {
  let s = '';
  for (const b of octets) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64url(texte: string): Uint8Array {
  const b = atob(texte.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (texte.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export const aleatoire = (n = 32) => base64url(crypto.getRandomValues(new Uint8Array(n)));

export function egal(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

async function hmac(secret: string, texte: string): Promise<string> {
  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', cle, new TextEncoder().encode(texte))));
}

export type Fournisseur = 'github' | 'google';
export const fournisseurValide = (f: unknown): f is Fournisseur => f === 'github' || f === 'google';

/** Identité de connexion : fournisseur et numéro du compte chez lui (qui ne change jamais), « github:123 ». */
export const idIdentite = (fournisseur: Fournisseur, id: string | number) => `${fournisseur}:${id}`;
export const identiteValide = (id: unknown): id is string =>
  typeof id === 'string' && /^(github:\d{1,20}|google:[\w.-]{1,255})$/.test(id);
export const fournisseurDe = (identite: string) => identite.split(':')[0] as Fournisseur;

/** Ce que Lantern confie au fournisseur (GitHub ou Google) pendant la connexion, et qu'il rend tel quel au retour. */
export interface Etat {
  fournisseur: Fournisseur;
  port: number; // port du serveur local de Lantern (127.0.0.1)
  nonce: string; // secret de la demande, connu seulement du serveur local
  appareil: string; // nom du PC
  expire: number; // ms depuis 1970
  lien?: number; // « Ajouter un compte… » : compte du PC déjà connecté auquel rattacher l'identité
}

export async function signerEtat(etat: Etat, secret: string): Promise<string> {
  const corps = base64url(new TextEncoder().encode(JSON.stringify(etat)));
  return `${corps}.${await hmac(secret, corps)}`;
}

/** État vérifié (signature et expiration), ou null. */
export async function lireEtat(texte: unknown, secret: string, maintenant = Date.now()): Promise<Etat | null> {
  if (typeof texte !== 'string') return null;
  const [corps, signature, reste] = texte.split('.');
  if (!corps || !signature || reste !== undefined) return null;
  if (!egal(signature, await hmac(secret, corps))) return null;
  try {
    const etat = JSON.parse(new TextDecoder().decode(deBase64url(corps))) as Etat;
    if (typeof etat.expire !== 'number' || etat.expire < maintenant) return null;
    if (!portValide(etat.port) || !nonceValide(etat.nonce)) return null;
    // États signés avant la connexion Google (service 1.0) : toujours GitHub.
    etat.fournisseur ??= 'github';
    if (!fournisseurValide(etat.fournisseur)) return null;
    if (etat.lien !== undefined && !Number.isInteger(etat.lien)) return null;
    return etat;
  } catch {
    return null;
  }
}

export const portValide = (p: unknown): p is number =>
  typeof p === 'number' && Number.isInteger(p) && p >= 1024 && p <= 65535;
export const nonceValide = (n: unknown): n is string => typeof n === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(n);

/** Nom du PC tel qu'affiché dans la liste des appareils (sans caractère de contrôle, 60 caractères au plus). */
export function nomAppareil(nom: unknown): string {
  // eslint-disable-next-line no-control-regex
  const propre = typeof nom === 'string' ? nom.replace(/[\0-\x1f\x7f]/g, '').trim() : '';
  return (propre || 'PC').slice(0, 60);
}

/**
 * Identité lue dans le jeton d'identité (id_token) que Google renvoie à l'échange du code. Le jeton arrive directement
 * de Google par HTTPS (échange côté serveur) : sa signature n'a pas à être vérifiée (OpenID Connect, § 3.1.3.7), mais
 * l'émetteur, le destinataire et l'expiration le sont. Renvoie null si le jeton ne convient pas.
 */
export function identiteGoogle(
  jeton: unknown,
  clientId: string,
  maintenant = Date.now(),
): { id: string; nom: string } | null {
  if (typeof jeton !== 'string') return null;
  const parties = jeton.split('.');
  if (parties.length !== 3) return null;
  try {
    const infos = JSON.parse(new TextDecoder().decode(deBase64url(parties[1]))) as Record<string, unknown>;
    if (infos.iss !== 'https://accounts.google.com' && infos.iss !== 'accounts.google.com') return null;
    const destinataires = Array.isArray(infos.aud) ? infos.aud : [infos.aud];
    if (!destinataires.includes(clientId)) return null;
    if (typeof infos.exp !== 'number' || infos.exp * 1000 < maintenant) return null;
    if (typeof infos.sub !== 'string' || !/^[\w.-]{1,255}$/.test(infos.sub)) return null;
    const email = typeof infos.email === 'string' && infos.email_verified !== false ? infos.email : '';
    return { id: infos.sub, nom: email || `Google ${infos.sub.slice(-6)}` };
  } catch {
    return null;
  }
}
