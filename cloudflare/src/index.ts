// Service de synchronisation des livres de Lantern (https://lantern.romainpiau.dev).
//
// Connexion (navigateur, avec un compte GitHub ou Google) :
//   GET  /v1/auth/login?fournisseur=github|google&port=&nonce=&appareil=[&choisir=1]
//                                   lancée par Lantern : renvoie vers la page d'autorisation du fournisseur
//                                   (sans fournisseur : GitHub, comme Lantern 0.11 et 0.12)
//   GET  /v1/auth/callback          retour de GitHub ┐ vérifient le compte, puis renvoient vers le serveur local de
//   GET  /v1/auth/callback/google   retour de Google ┘ Lantern (http://127.0.0.1:<port>/api/compte/retour?code=&nonce=)
//   POST /v1/auth/exchange          { code, nonce } → { jeton, compte, appareil } (code à usage unique, 5 minutes)
//                                   ajout d'un compte : → { lie, compte, identites } (Bearer du PC qui l'a demandé)
// Un compte peut avoir plusieurs identités (un compte GitHub, un compte Google) : chacune y mène.
// Lantern (Authorization: Bearer <jeton du PC>) :
//   GET    /v1/account               compte, identités, espace utilisé, PC connectés
//   POST   /v1/auth/link             { fournisseur, port, nonce, appareil } → { url } : page de connexion qui rattache
//                                   une autre identité au compte (même retour que la connexion, puis échange du code)
//   DELETE /v1/identities/:id        retire une identité du compte (jamais la dernière)
//   POST   /v1/auth/logout          déconnecte ce PC
//   DELETE /v1/devices/:id        déconnecte un autre PC du compte
//   GET    /v1/changes?depuis=N fichiers changés depuis la version N du compte (1000 au plus par page)
//   GET    /v1/blobs/:empreinte  contenu d'un fichier
//   PUT    /v1/files?chemin=&base=&empreinte=   envoie un fichier (corps : son contenu) ; base : empreinte que
//                                   le PC croit être celle du service (vide : fichier absent) ; sinon 409
//   DELETE /v1/files?chemin=&base=              supprime un fichier (gardé 30 jours dans la corbeille)
//   GET    /v1/trash            fichiers supprimés encore récupérables
//   POST   /v1/trash            { chemin } : récupère un fichier supprimé
// Administrateur (Authorization: Bearer <ADMIN_JETON>) :
//   GET  /v1/admin/accounts          liste des comptes
//   POST /v1/admin/accounts/:id      { bloque?: raison | null, quota?: octets | null }
// GET /, /fr                       page d'accueil en anglais, en français (/ : page d'accueil de l'écran Google)
// GET /v1/health                    état du service et fournisseurs de connexion disponibles
// GET /privacy, /fr/privacy         règles de confidentialité (/privacy : lien de l'écran de consentement Google)
//
// Les pages et les messages d'erreur (`erreur`) sont en anglais ; Lantern traduit ceux qui ont un `code`.
//
// Le service ne garde que l'identifiant et le nom des identités (login GitHub ou adresse Google), le nom donné à
// chaque PC et les livres. L'accès obtenu pendant la connexion sert une seule fois, à lire l'identité du compte, puis
// il est révoqué.

import { pageAccueil } from './accueil.ts';
import { pageConfidentialite } from './confidentialite.ts';
import {
  aleatoire,
  cheminValide,
  egal,
  empreinteValide,
  type Etat,
  type Fournisseur,
  fournisseurDe,
  fournisseurValide,
  identiteGoogle,
  identiteValide,
  idIdentite,
  lireEtat,
  nomAppareil,
  nonceValide,
  portValide,
  sha256,
  signerEtat,
} from './outils.ts';

export interface Env {
  DB: D1Database;
  FICHIERS: R2Bucket;
  // Identifiants des applications OAuth (fournisseur sans secret : connexion indisponible avec lui).
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SECRET_ETAT: string;
  ADMIN_JETON: string;
  QUOTA_DEFAUT: string;
  TAILLE_MAX: string;
  // « 1 » seulement en développement (.dev.vars) : connexion d'essai sans fournisseur.
  ESSAI?: string;
}

const VERSION = '1.2.0';
const MINUTE = 60_000;
const JOUR = 24 * 60 * MINUTE;
const CORBEILLE_JOURS = 30;

function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
const erreur = (statut: number, message: string, extra: Record<string, unknown> = {}) =>
  json({ erreur: message, ...extra }, statut);

const maintenant = () => new Date().toISOString();
const cleContenu = (compte: number, empreinte: string) => `c/${compte}/${empreinte}`;

// Page affichée dans le navigateur pendant la connexion (en cas de problème seulement : sinon, c'est Lantern qui répond).
function page(titre: string, texte: string, statut = 400): Response {
  const echapper = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Lantern</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1116;color:#dce6ec;
font:16px system-ui,'Segoe UI',sans-serif}main{max-width:32rem;padding:24px}h1{color:#e8a948;font-size:1.3rem}</style>
<main><h1>${echapper(titre)}</h1><p>${echapper(texte)}</p></main></html>`;
  return new Response(html, {
    status: statut,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

// ----- Connexion avec GitHub ou Google -----

/** Fournisseurs de connexion configurés (identifiant et secret présents). */
function configures(env: Env): Fournisseur[] {
  const liste: Fournisseur[] = [];
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) liste.push('github');
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) liste.push('google');
  return liste;
}

/** Fournisseurs proposés ; en essai (ESSAI=1), ceux qui ne sont pas configurés connectent un compte d'essai. */
const fournisseurs = (env: Env): Fournisseur[] => (env.ESSAI === '1' ? ['github', 'google'] : configures(env));
const essaiSans = (env: Env, f: Fournisseur) => env.ESSAI === '1' && !configures(env).includes(f);

const NOMS: Record<Fournisseur, string> = { github: 'GitHub', google: 'Google' };

// Le retour GitHub garde l'adresse déclarée dans l'OAuth App « Lantern » depuis la 0.11.
const adresseRetour = (url: URL, f: Fournisseur) =>
  `${url.origin}${f === 'github' ? '/v1/auth/callback' : '/v1/auth/callback/google'}`;

async function demarrerConnexion(url: URL, env: Env): Promise<Response> {
  const f = url.searchParams.get('fournisseur') || 'github';
  if (!fournisseurValide(f) || !fournisseurs(env).includes(f) || !env.SECRET_ETAT)
    return page(
      'Sign-in unavailable',
      fournisseurValide(f)
        ? `Signing in with ${NOMS[f]} is not set up on the sync service yet.`
        : 'Unknown sign-in provider.',
      503,
    );
  const port = Number(url.searchParams.get('port'));
  const nonce = url.searchParams.get('nonce');
  if (!portValide(port) || !nonceValide(nonce))
    return page('Sign-in failed', 'Invalid sign-in request: start signing in again from Lantern.');
  const etat = await signerEtat(
    {
      fournisseur: f,
      port,
      nonce,
      appareil: nomAppareil(url.searchParams.get('appareil')),
      expire: Date.now() + 10 * MINUTE,
    },
    env.SECRET_ETAT,
  );
  return Response.redirect(adresseFournisseur(url, env, f, etat, url.searchParams.get('choisir') === '1'), 302);
}

/** Page d'autorisation du fournisseur, qui revient sur l'adresse de retour avec l'état signé. */
function adresseFournisseur(url: URL, env: Env, f: Fournisseur, etat: string, choisir: boolean): string {
  if (essaiSans(env, f)) {
    // Essai sans fournisseur : retour direct, avec un code qui désigne une identité d'essai.
    const retour = new URL(adresseRetour(url, f));
    retour.searchParams.set('state', etat);
    retour.searchParams.set('code', `essai-${Number(url.searchParams.get('essai')) || 1}`);
    return retour.toString();
  }
  let cible: URL;
  if (f === 'github') {
    cible = new URL('https://github.com/login/oauth/authorize');
    cible.searchParams.set('client_id', env.GITHUB_CLIENT_ID as string);
    cible.searchParams.set('allow_signup', 'true');
  } else {
    cible = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    cible.searchParams.set('client_id', env.GOOGLE_CLIENT_ID as string);
    cible.searchParams.set('response_type', 'code');
    cible.searchParams.set('scope', 'openid email');
    cible.searchParams.set('access_type', 'online');
  }
  if (choisir) cible.searchParams.set('prompt', 'select_account');
  cible.searchParams.set('redirect_uri', adresseRetour(url, f));
  cible.searchParams.set('state', etat);
  return cible.toString();
}

/** « Ajouter un compte… » : comme la connexion, mais l'identité obtenue sera rattachée au compte de ce PC. */
async function demarrerLien(req: Request, url: URL, env: Env, s: Session): Promise<Response> {
  const corps = (await req.json().catch(() => null)) as {
    fournisseur?: unknown;
    port?: unknown;
    nonce?: unknown;
    appareil?: unknown;
  } | null;
  if (!corps || !fournisseurValide(corps.fournisseur) || !portValide(corps.port) || !nonceValide(corps.nonce))
    return erreur(400, 'Invalid request.');
  if (!fournisseurs(env).includes(corps.fournisseur) || !env.SECRET_ETAT)
    return erreur(503, `Signing in with ${NOMS[corps.fournisseur]} is not available.`);
  const etat = await signerEtat(
    {
      fournisseur: corps.fournisseur,
      port: corps.port,
      nonce: corps.nonce,
      appareil: nomAppareil(corps.appareil),
      expire: Date.now() + 10 * MINUTE,
      lien: s.compte,
    },
    env.SECRET_ETAT,
  );
  return json({ url: adresseFournisseur(url, env, corps.fournisseur, etat, true) });
}

interface Identite {
  id: string; // « github:123 » ou « google:… »
  nom: string; // login GitHub ou adresse Google
}

/** Échange le code de GitHub, lit l'identité du compte, puis révoque l'accès obtenu. */
async function identiteGithub(code: string, url: URL, env: Env, ctx: ExecutionContext): Promise<Identite> {
  const rep = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'lantern-sync' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: adresseRetour(url, 'github'),
    }),
  });
  const jeton = (await rep.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!jeton.access_token) throw new Error(jeton.error_description || 'GitHub refused the sign-in.');
  const acces = jeton.access_token;
  const moi = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${acces}`, Accept: 'application/vnd.github+json', 'User-Agent': 'lantern-sync' },
  });
  const compte = (await moi.json().catch(() => ({}))) as { id?: unknown; login?: unknown };
  // L'accès à GitHub n'a servi qu'à lire l'identité : il est révoqué aussitôt.
  ctx.waitUntil(
    fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'lantern-sync',
      },
      body: JSON.stringify({ access_token: acces }),
    }).catch(() => {}),
  );
  if (!moi.ok || typeof compte.id !== 'number' || typeof compte.login !== 'string')
    throw new Error("GitHub did not give the account's identity.");
  return { id: idIdentite('github', compte.id), nom: compte.login };
}

/** Échange le code de Google, lit l'identité dans le jeton d'identité, puis révoque l'accès obtenu. */
async function identiteDeGoogle(code: string, url: URL, env: Env, ctx: ExecutionContext): Promise<Identite> {
  const rep = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID as string,
      client_secret: env.GOOGLE_CLIENT_SECRET as string,
      code,
      grant_type: 'authorization_code',
      redirect_uri: adresseRetour(url, 'google'),
    }),
  });
  const jeton = (await rep.json().catch(() => ({}))) as {
    access_token?: string;
    id_token?: string;
    error_description?: string;
  };
  if (jeton.access_token)
    ctx.waitUntil(
      fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: jeton.access_token }),
      }).catch(() => {}),
    );
  if (!rep.ok || !jeton.id_token) throw new Error(jeton.error_description || 'Google refused the sign-in.');
  const identite = identiteGoogle(jeton.id_token, env.GOOGLE_CLIENT_ID as string);
  if (!identite) throw new Error("Google did not give the account's identity.");
  return { id: idIdentite('google', identite.id), nom: identite.nom };
}

/** Compte auquel mène une identité ; le crée (numéro négatif suivant) à la première connexion. */
async function compteDe(env: Env, identite: Identite, essais = 3): Promise<number> {
  const quand = maintenant();
  const connue = await env.DB.prepare('SELECT compte FROM identites WHERE id = ?')
    .bind(identite.id)
    .first<{ compte: number }>();
  if (connue) {
    await env.DB.batch([
      env.DB.prepare('UPDATE identites SET nom = ?, vu = ? WHERE id = ?').bind(identite.nom, quand, identite.id),
      env.DB.prepare('UPDATE comptes SET vu = ? WHERE id = ?').bind(quand, connue.compte),
    ]);
    return connue.compte;
  }
  // Une seule transaction : si la même identité se connecte au même moment ailleurs (ou si le numéro est pris),
  // une insertion échoue et rien n'est créé ; on recommence.
  try {
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO comptes (id, login, cree, vu) SELECT MIN(COALESCE(MIN(id), 0), 0) - 1, ?1, ?2, ?2 FROM comptes',
      ).bind(identite.nom, quand),
      env.DB.prepare(
        'INSERT INTO identites (id, compte, nom, cree, vu) VALUES (?1, (SELECT MIN(id) FROM comptes), ?2, ?3, ?3)',
      ).bind(identite.id, identite.nom, quand),
    ]);
  } catch (e) {
    if (essais <= 0) throw e;
  }
  return compteDe(env, identite, essais - 1);
}

/** Ouvre une session (nouveau PC) sur le compte de l'identité ; renvoie la clé du PC, ou la raison du blocage. */
async function ouvrirSession(
  env: Env,
  identite: Identite,
  nom: string,
): Promise<{ jeton: string; appareil: string; compte: number } | { bloque: string }> {
  const compte = await compteDe(env, identite);
  const ligne = await env.DB.prepare('SELECT bloque FROM comptes WHERE id = ?').bind(compte).first<{
    bloque: string | null;
  }>();
  if (ligne?.bloque) return { bloque: ligne.bloque };
  const jeton = aleatoire(32);
  const appareil = aleatoire(9);
  await env.DB.prepare('INSERT INTO appareils (id, compte, nom, jeton, cree, vu) VALUES (?1, ?2, ?3, ?4, ?5, ?5)')
    .bind(appareil, compte, nom, await sha256(jeton), maintenant())
    .run();
  return { jeton, appareil, compte };
}

async function retourConnexion(f: Fournisseur, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const etat = await lireEtat(url.searchParams.get('state'), env.SECRET_ETAT);
  if (!etat || etat.fournisseur !== f)
    return page('Sign-in expired', 'This sign-in request has expired or is invalid: start it again from Lantern.');
  if (url.searchParams.get('error'))
    return page(
      'Sign-in cancelled',
      `Authorization was refused on ${NOMS[f]}. You can start signing in again from Lantern.`,
    );
  const code = url.searchParams.get('code');
  const essai = essaiSans(env, f) && code?.match(/^essai-(\d{1,6})$/);
  if (essai) {
    const n = Number(essai[1]);
    return terminerConnexion(env, { id: idIdentite(f, f === 'github' ? n : `essai-${n}`), nom: `essai-${n}` }, etat);
  }
  if (!code || !configures(env).includes(f))
    return page('Sign-in failed', `${NOMS[f]} did not return an authorization code.`);
  let identite: Identite;
  try {
    identite = f === 'github' ? await identiteGithub(code, url, env, ctx) : await identiteDeGoogle(code, url, env, ctx);
  } catch (e) {
    return page('Sign-in failed', (e as Error).message, 502);
  }
  return terminerConnexion(env, identite, etat);
}

/** Ouvre la session du PC et renvoie vers Lantern avec un code à usage unique (5 minutes). */
async function terminerConnexion(env: Env, identite: Identite, etat: Etat): Promise<Response> {
  // Ajout d'un compte : rien n'est rattaché ici, mais seulement à l'échange du code par le PC qui l'a demandé (le code
  // ne revient qu'au serveur local de ce PC, qui seul connaît le nonce).
  let ouverte: { jeton: string; appareil: string; compte: number };
  if (etat.lien !== undefined) ouverte = { jeton: '', appareil: '', compte: etat.lien };
  else {
    const r = await ouvrirSession(env, identite, etat.appareil);
    if ('bloque' in r) return page('Account blocked', `This account cannot use sync: ${r.bloque}`, 403);
    ouverte = r;
  }
  const echange = aleatoire(24);
  await env.DB.prepare(
    'INSERT INTO connexions (code, nonce, jeton, compte, appareil, expire, identite, identite_nom) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
  )
    .bind(
      await sha256(echange),
      etat.nonce,
      ouverte.jeton,
      ouverte.compte,
      ouverte.appareil,
      new Date(Date.now() + 5 * MINUTE).toISOString(),
      identite.id,
      identite.nom,
    )
    .run();
  const local = new URL(`http://127.0.0.1:${etat.port}/api/compte/retour`);
  local.searchParams.set('code', echange);
  local.searchParams.set('nonce', etat.nonce);
  return Response.redirect(local.toString(), 302);
}

/** Compte tel que Lantern le connaît : numéro, nom affiché, et l'identité (fournisseur, nom) qui a servi. */
const comptePublic = (id: number, login: string, identite: Identite) => ({
  id,
  login,
  identite: identite.id,
  fournisseur: fournisseurDe(identite.id),
  nom: identite.nom,
});

async function identitesDe(env: Env, compte: number) {
  const lignes = await env.DB.prepare('SELECT id, nom, cree, vu FROM identites WHERE compte = ? ORDER BY cree, id')
    .bind(compte)
    .all<{ id: string; nom: string; cree: string; vu: string }>();
  return lignes.results.map((r) => ({ ...r, fournisseur: fournisseurDe(r.id) }));
}

/**
 * Rattache une identité au compte. Si elle mène déjà à un autre compte, celui-ci est fondu dans le compte s'il n'a
 * jamais eu de fichier (ses identités et ses PC passent au compte) ; sinon, l'ajout est refusé.
 */
async function rattacher(env: Env, compte: number, identite: Identite): Promise<Response | null> {
  const quand = maintenant();
  const nom = NOMS[fournisseurDe(identite.id)];
  const connue = await env.DB.prepare(
    'SELECT i.compte, c.bloque FROM identites i LEFT JOIN comptes c ON c.id = i.compte WHERE i.id = ?',
  )
    .bind(identite.id)
    .first<{ compte: number; bloque: string | null }>();
  if (!connue) {
    await env.DB.prepare(
      'INSERT INTO identites (id, compte, nom, cree, vu) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT (id) DO NOTHING',
    )
      .bind(identite.id, compte, identite.nom, quand)
      .run();
    const proprietaire = await env.DB.prepare('SELECT compte FROM identites WHERE id = ?')
      .bind(identite.id)
      .first<{ compte: number }>();
    return proprietaire?.compte === compte ? null : rattacher(env, compte, identite);
  }
  if (connue.compte === compte) {
    await env.DB.prepare('UPDATE identites SET nom = ?, vu = ? WHERE id = ?')
      .bind(identite.nom, quand, identite.id)
      .run();
    return null;
  }
  if (connue.bloque)
    return erreur(403, `This ${nom} account is linked to a blocked account: it cannot be added.`, {
      code: 'bloque',
    });
  const fichiers = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM fichiers WHERE compte = ?1) + (SELECT COUNT(*) FROM contenus WHERE compte = ?1) AS n',
  )
    .bind(connue.compte)
    .first<{ n: number }>();
  if ((fichiers?.n ?? 0) > 0)
    return erreur(
      409,
      `This ${nom} account (${identite.nom}) already leads to another Lantern account that contains books: it cannot be added to this one.`,
      { code: 'identite-utilisee' },
    );
  // L'autre compte n'a jamais eu de fichier : il disparaît, ses identités et ses PC rejoignent ce compte.
  await env.DB.batch([
    env.DB.prepare('UPDATE identites SET compte = ?1 WHERE compte = ?2').bind(compte, connue.compte),
    env.DB.prepare('UPDATE identites SET nom = ?, vu = ? WHERE id = ?').bind(identite.nom, quand, identite.id),
    env.DB.prepare('UPDATE appareils SET compte = ?1 WHERE compte = ?2').bind(compte, connue.compte),
    env.DB.prepare('DELETE FROM connexions WHERE compte = ?').bind(connue.compte),
    env.DB.prepare('DELETE FROM comptes WHERE id = ?').bind(connue.compte),
  ]);
  return null;
}

async function echangerCode(req: Request, env: Env): Promise<Response> {
  const corps = (await req.json().catch(() => null)) as { code?: unknown; nonce?: unknown } | null;
  if (!corps || typeof corps.code !== 'string' || !nonceValide(corps.nonce)) return erreur(400, 'Invalid request.');
  const cle = await sha256(corps.code);
  const ligne = await env.DB.prepare(
    'SELECT c.nonce, c.jeton, c.appareil, c.expire, c.identite, c.identite_nom, a.nom, c.compte, k.login FROM connexions c LEFT JOIN appareils a ON a.id = c.appareil LEFT JOIN comptes k ON k.id = c.compte WHERE c.code = ?',
  )
    .bind(cle)
    .first<{
      nonce: string;
      jeton: string;
      appareil: string;
      expire: string;
      identite: string | null;
      identite_nom: string | null;
      nom: string | null;
      compte: number;
      login: string | null;
    }>();
  await env.DB.prepare('DELETE FROM connexions WHERE code = ?').bind(cle).run();
  if (!ligne || !egal(ligne.nonce, corps.nonce) || ligne.expire < maintenant())
    return erreur(400, 'Unknown or expired sign-in code: start signing in again.');
  // Connexion commencée avant les identités (service 1.0) : le compte porte le numéro de son compte GitHub.
  const identite = {
    id: ligne.identite || idIdentite('github', ligne.compte),
    nom: ligne.identite_nom || ligne.login || '',
  };
  if (!ligne.jeton) {
    // Ajout d'un compte : seul un PC connecté au compte qui l'a demandé peut le terminer.
    const s = await session(req, env);
    if (s instanceof Response) return s;
    if (s.compte !== ligne.compte) return erreur(400, 'Unknown or expired sign-in code: start signing in again.');
    const refus = await rattacher(env, s.compte, identite);
    if (refus) return refus;
    return json({
      lie: true,
      compte: comptePublic(s.compte, s.login, identite),
      identites: await identitesDe(env, s.compte),
    });
  }
  return json({
    jeton: ligne.jeton,
    compte: comptePublic(ligne.compte, ligne.login || identite.nom, identite),
    appareil: { id: ligne.appareil, nom: ligne.nom },
  });
}

/** Retire une identité du compte ; la dernière reste (le compte ne serait plus joignable). */
async function retirerIdentite(id: string, env: Env, s: Session): Promise<Response> {
  const liste = await identitesDe(env, s.compte);
  if (!liste.some((i) => i.id === id)) return erreur(404, 'Unknown identity for this account.');
  if (liste.length < 2)
    return erreur(409, 'This is the only way to sign in to this account: it cannot be removed.', {
      code: 'derniere-identite',
    });
  const retiree = liste.find((i) => i.id === id);
  const reste = liste.find((i) => i.id !== id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM identites WHERE id = ? AND compte = ?').bind(id, s.compte),
    // Le nom affiché du compte était celui de l'identité retirée : il prend celui d'une identité restante.
    env.DB.prepare('UPDATE comptes SET login = ?1 WHERE id = ?2 AND login = ?3').bind(
      reste?.nom ?? s.login,
      s.compte,
      retiree?.nom ?? '',
    ),
  ]);
  return infosCompte(env, { ...s, login: s.login === retiree?.nom ? (reste?.nom ?? s.login) : s.login });
}

// ----- PC connecté -----

interface Session {
  appareil: string;
  compte: number;
  login: string;
  quota: number;
}

async function session(req: Request, env: Env): Promise<Session | Response> {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/);
  if (!m) return erreur(401, 'Sign-in required.', { code: 'connexion' });
  const ligne = await env.DB.prepare(
    'SELECT a.id, a.vu, c.id AS compte, c.login, c.quota, c.bloque FROM appareils a JOIN comptes c ON c.id = a.compte WHERE a.jeton = ?',
  )
    .bind(await sha256(m[1]))
    .first<{ id: string; vu: string; compte: number; login: string; quota: number | null; bloque: string | null }>();
  if (!ligne) return erreur(401, 'This PC was signed out of the sync service: sign in again.', { code: 'connexion' });
  if (ligne.bloque)
    return erreur(403, `This account can no longer use sync: ${ligne.bloque}`, { code: 'bloque', motif: ligne.bloque });
  if (Date.now() - Date.parse(ligne.vu) > 60 * MINUTE) {
    const quand = maintenant();
    await env.DB.batch([
      env.DB.prepare('UPDATE appareils SET vu = ? WHERE id = ?').bind(quand, ligne.id),
      env.DB.prepare('UPDATE comptes SET vu = ? WHERE id = ?').bind(quand, ligne.compte),
    ]);
  }
  return {
    appareil: ligne.id,
    compte: ligne.compte,
    login: ligne.login,
    quota: ligne.quota ?? (Number(env.QUOTA_DEFAUT) || 1024 ** 3),
  };
}

const utilise = async (env: Env, compte: number) =>
  (
    await env.DB.prepare(
      'SELECT COALESCE(SUM(taille), 0) AS n FROM fichiers WHERE compte = ? AND empreinte IS NOT NULL',
    )
      .bind(compte)
      .first<{ n: number }>()
  )?.n ?? 0;

async function infosCompte(env: Env, s: Session): Promise<Response> {
  const appareils = await env.DB.prepare('SELECT id, nom, cree, vu FROM appareils WHERE compte = ? ORDER BY vu DESC')
    .bind(s.compte)
    .all<{ id: string; nom: string; cree: string; vu: string }>();
  return json({
    compte: { id: s.compte, login: s.login },
    identites: await identitesDe(env, s.compte),
    appareil: s.appareil,
    quota: s.quota,
    utilise: await utilise(env, s.compte),
    appareils: appareils.results,
  });
}

async function changements(url: URL, env: Env, s: Session): Promise<Response> {
  const depuis = Math.max(0, Math.floor(Number(url.searchParams.get('depuis')) || 0));
  const [compte, lignes] = await env.DB.batch([
    env.DB.prepare('SELECT version FROM comptes WHERE id = ?').bind(s.compte),
    env.DB.prepare(
      'SELECT chemin, empreinte, taille, version, modifie FROM fichiers WHERE compte = ? AND version > ? ORDER BY version LIMIT 1000',
    ).bind(s.compte, depuis),
  ]);
  const fichiers = lignes.results as { version: number }[];
  return json({
    version: (compte.results[0] as { version: number } | undefined)?.version ?? 0,
    fichiers,
    suite: fichiers.length === 1000,
  });
}

async function contenu(empreinte: string, env: Env, s: Session): Promise<Response> {
  const connu = await env.DB.prepare('SELECT 1 AS ok FROM contenus WHERE compte = ? AND empreinte = ?')
    .bind(s.compte, empreinte)
    .first();
  const objet = connu ? await env.FICHIERS.get(cleContenu(s.compte, empreinte)) : null;
  if (!objet) return erreur(404, 'Content not found.');
  return new Response(objet.body, {
    headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Empreinte': empreinte },
  });
}

/**
 * Fait pointer `chemin` vers un contenu déjà rangé (empreinte) ou le supprime (empreinte null), si le fichier du
 * service est toujours celui que le PC croit (base, '' pour absent). Renvoie la nouvelle version, ou null (conflit).
 * Toutes les instructions passent dans une seule transaction D1 : la vérification de `base` et l'écriture aussi.
 */
async function lier(
  env: Env,
  s: Session,
  chemin: string,
  base: string,
  empreinte: string | null,
  taille: number,
): Promise<number | null> {
  const quand = maintenant();
  const verifier = env.DB.prepare(
    "UPDATE comptes SET version = version + 1 WHERE id = ?1 AND COALESCE((SELECT empreinte FROM fichiers WHERE compte = ?1 AND chemin = ?2), '') = ?3",
  ).bind(s.compte, chemin, base);
  const ecrire = empreinte
    ? env.DB.prepare(
        'INSERT INTO fichiers (compte, chemin, empreinte, ancienne, taille, version, modifie, appareil) SELECT ?1, ?2, ?3, NULL, ?4, version, ?5, ?6 FROM comptes WHERE id = ?1 AND changes() = 1 ON CONFLICT (compte, chemin) DO UPDATE SET empreinte = excluded.empreinte, ancienne = NULL, taille = excluded.taille, version = excluded.version, modifie = excluded.modifie, appareil = excluded.appareil',
      ).bind(s.compte, chemin, empreinte, taille, quand, s.appareil)
    : env.DB.prepare(
        'UPDATE fichiers SET ancienne = empreinte, empreinte = NULL, taille = 0, version = (SELECT version FROM comptes WHERE id = ?1), modifie = ?3, appareil = ?4 WHERE compte = ?1 AND chemin = ?2 AND changes() = 1',
      ).bind(s.compte, chemin, quand, s.appareil);
  // L'ancien contenu n'est plus utilisé par aucun fichier : il part dans la corbeille (effacé après 30 jours).
  const orpheliner = env.DB.prepare(
    "UPDATE contenus SET orphelin = ?3 WHERE compte = ?1 AND empreinte = ?2 AND ?2 <> '' AND orphelin IS NULL AND NOT EXISTS (SELECT 1 FROM fichiers WHERE compte = ?1 AND empreinte = ?2)",
  ).bind(s.compte, base, quand);
  const instructions = [verifier, ecrire, orpheliner];
  if (empreinte)
    instructions.unshift(
      env.DB.prepare('UPDATE contenus SET orphelin = NULL WHERE compte = ? AND empreinte = ?').bind(
        s.compte,
        empreinte,
      ),
    );
  const resultats = await env.DB.batch(instructions);
  if (resultats[instructions.indexOf(ecrire)].meta.changes !== 1) return null;
  const v = await env.DB.prepare('SELECT version FROM fichiers WHERE compte = ? AND chemin = ?')
    .bind(s.compte, chemin)
    .first<{ version: number }>();
  return v?.version ?? null;
}

const conflit = async (env: Env, s: Session, chemin: string) => {
  const actuel = await env.DB.prepare('SELECT empreinte, version FROM fichiers WHERE compte = ? AND chemin = ?')
    .bind(s.compte, chemin)
    .first<{ empreinte: string | null; version: number }>();
  return erreur(409, 'This file changed on the service since this PC last synced.', {
    code: 'conflit',
    actuelle: actuel?.empreinte ?? null,
  });
};

async function envoyer(req: Request, url: URL, env: Env, s: Session): Promise<Response> {
  const chemin = url.searchParams.get('chemin');
  const base = url.searchParams.get('base') ?? '';
  const empreinte = url.searchParams.get('empreinte');
  if (!cheminValide(chemin)) return erreur(400, 'File path refused.');
  if (base && !empreinteValide(base)) return erreur(400, 'Invalid base hash.');
  if (!empreinteValide(empreinte)) return erreur(400, 'Invalid hash.');
  const max = Number(env.TAILLE_MAX) || 50 * 1024 ** 2;
  const annoncee = Number(req.headers.get('Content-Length'));
  if (annoncee > max)
    return erreur(413, `File too big (${Math.round(max / 1024 ** 2)} MB at most).`, { code: 'taille' });

  const actuel = await env.DB.prepare('SELECT empreinte, taille FROM fichiers WHERE compte = ? AND chemin = ?')
    .bind(s.compte, chemin)
    .first<{ empreinte: string | null; taille: number }>();
  if ((actuel?.empreinte ?? '') !== base) return conflit(env, s, chemin);

  const donnees = await req.arrayBuffer();
  if (donnees.byteLength > max)
    return erreur(413, `File too big (${Math.round(max / 1024 ** 2)} MB at most).`, { code: 'taille' });
  if ((await sha256(donnees)) !== empreinte) return erreur(400, 'The content received does not match its hash.');
  const libre = s.quota - (await utilise(env, s.compte)) + (actuel?.empreinte ? actuel.taille : 0);
  if (donnees.byteLength > libre)
    return erreur(413, "This account's sync space is full.", { code: 'quota', quota: s.quota });

  const range = await env.DB.prepare('SELECT 1 AS ok FROM contenus WHERE compte = ? AND empreinte = ?')
    .bind(s.compte, empreinte)
    .first();
  if (!range) {
    await env.FICHIERS.put(cleContenu(s.compte, empreinte), donnees);
    await env.DB.prepare(
      'INSERT INTO contenus (compte, empreinte, taille, orphelin) VALUES (?, ?, ?, NULL) ON CONFLICT (compte, empreinte) DO UPDATE SET orphelin = NULL',
    )
      .bind(s.compte, empreinte, donnees.byteLength)
      .run();
  }
  const version = await lier(env, s, chemin, base, empreinte, donnees.byteLength);
  if (version === null) return conflit(env, s, chemin);
  return json({ chemin, empreinte, version });
}

async function supprimer(url: URL, env: Env, s: Session): Promise<Response> {
  const chemin = url.searchParams.get('chemin');
  const base = url.searchParams.get('base') ?? '';
  if (!cheminValide(chemin)) return erreur(400, 'File path refused.');
  if (!empreinteValide(base)) return erreur(400, 'Invalid base hash.');
  const version = await lier(env, s, chemin, base, null, 0);
  if (version === null) return conflit(env, s, chemin);
  return json({ chemin, empreinte: null, version });
}

async function corbeille(env: Env, s: Session): Promise<Response> {
  const lignes = await env.DB.prepare(
    'SELECT f.chemin, f.modifie, c.taille FROM fichiers f JOIN contenus c ON c.compte = f.compte AND c.empreinte = f.ancienne WHERE f.compte = ? AND f.empreinte IS NULL ORDER BY f.modifie DESC LIMIT 500',
  )
    .bind(s.compte)
    .all();
  return json({ jours: CORBEILLE_JOURS, fichiers: lignes.results });
}

async function recuperer(req: Request, env: Env, s: Session): Promise<Response> {
  const corps = (await req.json().catch(() => null)) as { chemin?: unknown } | null;
  if (!cheminValide(corps?.chemin)) return erreur(400, 'File path refused.');
  const ligne = await env.DB.prepare(
    'SELECT f.ancienne, c.taille FROM fichiers f JOIN contenus c ON c.compte = f.compte AND c.empreinte = f.ancienne WHERE f.compte = ? AND f.chemin = ? AND f.empreinte IS NULL',
  )
    .bind(s.compte, corps.chemin)
    .first<{ ancienne: string; taille: number }>();
  if (!ligne) return erreur(404, 'This file is no longer in the trash.');
  if (ligne.taille > s.quota - (await utilise(env, s.compte)))
    return erreur(413, "This account's sync space is full.", { code: 'quota', quota: s.quota });
  const version = await lier(env, s, corps.chemin, '', ligne.ancienne, ligne.taille);
  if (version === null) return conflit(env, s, corps.chemin);
  return json({ chemin: corps.chemin, empreinte: ligne.ancienne, version });
}

// ----- Administrateur -----

function estAdmin(req: Request, env: Env): boolean {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/);
  return Boolean(env.ADMIN_JETON && m && egal(m[1], env.ADMIN_JETON));
}

async function admin(req: Request, chemin: string, env: Env): Promise<Response> {
  if (!estAdmin(req, env)) return erreur(401, 'Access denied.');
  if (chemin === '/v1/admin/accounts' && req.method === 'GET') {
    const lignes = await env.DB.prepare(
      `SELECT c.id, c.login, c.cree, c.vu, c.quota, c.bloque,
         (SELECT COALESCE(SUM(taille), 0) FROM fichiers f WHERE f.compte = c.id AND f.empreinte IS NOT NULL) AS utilise,
         (SELECT COUNT(*) FROM appareils a WHERE a.compte = c.id) AS appareils,
         (SELECT GROUP_CONCAT(i.id || ' ' || i.nom, ', ') FROM identites i WHERE i.compte = c.id) AS identites
       FROM comptes c ORDER BY c.vu DESC`,
    ).all();
    return json({ quotaDefaut: Number(env.QUOTA_DEFAUT), comptes: lignes.results });
  }
  const m = chemin.match(/^\/v1\/admin\/accounts\/(-?\d+)$/);
  if (m && req.method === 'POST') {
    const corps = (await req.json().catch(() => null)) as { bloque?: unknown; quota?: unknown } | null;
    if (!corps) return erreur(400, 'JSON expected.');
    const id = Number(m[1]);
    if (corps.bloque !== undefined) {
      if (corps.bloque !== null && typeof corps.bloque !== 'string') return erreur(400, 'bloque: text or null.');
      await env.DB.prepare('UPDATE comptes SET bloque = ? WHERE id = ?')
        .bind(corps.bloque ? String(corps.bloque).slice(0, 300) : null, id)
        .run();
    }
    if (corps.quota !== undefined) {
      if (corps.quota !== null && !(Number.isInteger(corps.quota) && (corps.quota as number) >= 0))
        return erreur(400, 'quota: whole number of bytes or null.');
      await env.DB.prepare('UPDATE comptes SET quota = ? WHERE id = ?').bind(corps.quota, id).run();
    }
    const ligne = await env.DB.prepare('SELECT id, login, quota, bloque FROM comptes WHERE id = ?').bind(id).first();
    return ligne ? json(ligne) : erreur(404, 'Unknown account.');
  }
  return erreur(404, 'Unknown address.');
}

// ----- Essais (wrangler dev seulement) -----

// /v1/test/login?fournisseur=&id=&nom=&appareil= : ouvre une session sans passer par le navigateur.
async function connexionEssai(url: URL, env: Env): Promise<Response> {
  const f = url.searchParams.get('fournisseur') || 'github';
  const id = url.searchParams.get('id') || '';
  if (!fournisseurValide(f) || !identiteValide(idIdentite(f, id))) return erreur(400, 'fournisseur and id expected.');
  const identite = { id: idIdentite(f, id), nom: url.searchParams.get('nom') || `essai-${id}` };
  const r = await ouvrirSession(env, identite, nomAppareil(url.searchParams.get('appareil')));
  if ('bloque' in r) return erreur(403, r.bloque);
  const k = await env.DB.prepare('SELECT login FROM comptes WHERE id = ?').bind(r.compte).first<{ login: string }>();
  return json({
    jeton: r.jeton,
    compte: comptePublic(r.compte, k?.login ?? identite.nom, identite),
    appareil: { id: r.appareil },
  });
}

// ----- Aiguillage -----

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const chemin = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (chemin === '/privacy' && req.method === 'GET') return pageConfidentialite('en');
      if (chemin === '/fr/privacy' && req.method === 'GET') return pageConfidentialite('fr');
      if (chemin === '/' && req.method === 'GET') return pageAccueil('en');
      if ((chemin === '/fr' || chemin === '/fr/') && req.method === 'GET') return pageAccueil('fr');
      if (chemin === '/v1/health')
        return json({ service: 'lantern-sync', version: VERSION, ok: true, fournisseurs: fournisseurs(env) });
      if (chemin === '/v1/auth/login' && req.method === 'GET') return demarrerConnexion(url, env);
      if (chemin === '/v1/auth/callback' && req.method === 'GET') return retourConnexion('github', url, env, ctx);
      if (chemin === '/v1/auth/callback/google' && req.method === 'GET')
        return retourConnexion('google', url, env, ctx);
      if (chemin === '/v1/auth/exchange' && req.method === 'POST') return echangerCode(req, env);
      // ESSAI n'est défini que dans .dev.vars (wrangler dev), jamais en production.
      if (chemin === '/v1/test/login' && env.ESSAI === '1') return connexionEssai(url, env);
      if (chemin.startsWith('/v1/admin/')) return admin(req, chemin, env);

      const s = await session(req, env);
      if (s instanceof Response) return s;
      if (chemin === '/v1/account' && req.method === 'GET') return infosCompte(env, s);
      if (chemin === '/v1/auth/link' && req.method === 'POST') return demarrerLien(req, url, env, s);
      const identite = chemin.match(/^\/v1\/identities\/([^/]+)$/);
      if (identite && req.method === 'DELETE') {
        const id = decodeURIComponent(identite[1]);
        if (!identiteValide(id)) return erreur(400, 'Invalid identity.');
        return retirerIdentite(id, env, s);
      }
      if (chemin === '/v1/auth/logout' && req.method === 'POST') {
        await env.DB.prepare('DELETE FROM appareils WHERE id = ?').bind(s.appareil).run();
        return json({ ok: true });
      }
      const appareil = chemin.match(/^\/v1\/devices\/([A-Za-z0-9_-]+)$/);
      if (appareil && req.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM appareils WHERE id = ? AND compte = ?').bind(appareil[1], s.compte).run();
        return infosCompte(env, s);
      }
      if (chemin === '/v1/changes' && req.method === 'GET') return changements(url, env, s);
      const c = chemin.match(/^\/v1\/blobs\/([0-9a-f]{64})$/);
      if (c && req.method === 'GET') return contenu(c[1], env, s);
      if (chemin === '/v1/files' && req.method === 'PUT') return envoyer(req, url, env, s);
      if (chemin === '/v1/files' && req.method === 'DELETE') return supprimer(url, env, s);
      if (chemin === '/v1/trash' && req.method === 'GET') return corbeille(env, s);
      if (chemin === '/v1/trash' && req.method === 'POST') return recuperer(req, env, s);
      return erreur(404, 'Unknown address.');
    } catch (e) {
      console.error(e);
      return erreur(500, 'Sync service error.');
    }
  },

  // Chaque nuit : connexions expirées, contenus inutilisés (envois interrompus), corbeille de plus de 30 jours.
  async scheduled(_c: ScheduledController, env: Env): Promise<void> {
    const quand = maintenant();
    await env.DB.prepare('DELETE FROM connexions WHERE expire < ?').bind(quand).run();
    await env.DB.prepare(
      'UPDATE contenus SET orphelin = ? WHERE orphelin IS NULL AND NOT EXISTS (SELECT 1 FROM fichiers f WHERE f.compte = contenus.compte AND f.empreinte = contenus.empreinte)',
    )
      .bind(quand)
      .run();
    const limite = new Date(Date.now() - CORBEILLE_JOURS * JOUR).toISOString();
    for (;;) {
      const lot = await env.DB.prepare('SELECT compte, empreinte FROM contenus WHERE orphelin < ? LIMIT 500')
        .bind(limite)
        .all<{ compte: number; empreinte: string }>();
      if (!lot.results.length) break;
      await env.FICHIERS.delete(lot.results.map((r) => cleContenu(r.compte, r.empreinte)));
      await env.DB.batch(
        lot.results.map((r) =>
          env.DB.prepare('DELETE FROM contenus WHERE compte = ? AND empreinte = ?').bind(r.compte, r.empreinte),
        ),
      );
    }
  },
};
