// Service de synchronisation des livres de Lantern (https://lantern.romainpiau.dev).
//
// Connexion (navigateur, avec un compte GitHub) :
//   GET  /v1/connexion?port=&nonce=&appareil=[&choisir=1]
//                                   lancée par Lantern : renvoie vers la page d'autorisation de GitHub
//   GET  /v1/connexion/retour       retour de GitHub : vérifie le compte, puis renvoie vers le serveur local de
//                                   Lantern (http://127.0.0.1:<port>/api/compte/retour?code=&nonce=)
//   POST /v1/connexion/echange      { code, nonce } → { jeton, compte, appareil } (code à usage unique, 5 minutes)
// Lantern (Authorization: Bearer <jeton du PC>) :
//   GET    /v1/compte               compte, espace utilisé, PC connectés
//   POST   /v1/deconnexion          déconnecte ce PC
//   DELETE /v1/appareils/:id        déconnecte un autre PC du compte
//   GET    /v1/changements?depuis=N fichiers changés depuis la version N du compte (1000 au plus par page)
//   GET    /v1/contenus/:empreinte  contenu d'un fichier
//   PUT    /v1/fichiers?chemin=&base=&empreinte=   envoie un fichier (corps : son contenu) ; base : empreinte que
//                                   le PC croit être celle du service (vide : fichier absent) ; sinon 409
//   DELETE /v1/fichiers?chemin=&base=              supprime un fichier (gardé 30 jours dans la corbeille)
//   GET    /v1/corbeille            fichiers supprimés encore récupérables
//   POST   /v1/corbeille            { chemin } : récupère un fichier supprimé
// Administrateur (Authorization: Bearer <ADMIN_JETON>) :
//   GET  /v1/admin/comptes          liste des comptes
//   POST /v1/admin/comptes/:id      { bloque?: raison | null, quota?: octets | null }
// GET /v1/sante
//
// Le service ne garde que le numéro et le nom du compte GitHub, le nom donné à chaque PC et les livres. L'accès à
// GitHub obtenu pendant la connexion sert une seule fois, à lire l'identité du compte, puis il est révoqué.

import {
  aleatoire,
  cheminValide,
  egal,
  empreinteValide,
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
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  SECRET_ETAT: string;
  ADMIN_JETON: string;
  QUOTA_DEFAUT: string;
  TAILLE_MAX: string;
  // « 1 » seulement en développement (.dev.vars) : connexion d'essai sans GitHub.
  ESSAI?: string;
}

const VERSION = '1.0.0';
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
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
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

// ----- Connexion avec GitHub -----

async function demarrerConnexion(url: URL, env: Env): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || env.GITHUB_CLIENT_ID === 'A_REMPLIR' || !env.SECRET_ETAT)
    return page('Connexion indisponible', "Le service de synchronisation n'est pas encore configuré.", 503);
  const port = Number(url.searchParams.get('port'));
  const nonce = url.searchParams.get('nonce');
  if (!portValide(port) || !nonceValide(nonce))
    return page('Connexion impossible', 'Demande de connexion invalide : relance la connexion depuis Lantern.');
  const etat = await signerEtat(
    { port, nonce, appareil: nomAppareil(url.searchParams.get('appareil')), expire: Date.now() + 10 * MINUTE },
    env.SECRET_ETAT,
  );
  const github = new URL('https://github.com/login/oauth/authorize');
  github.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  github.searchParams.set('redirect_uri', `${url.origin}/v1/connexion/retour`);
  github.searchParams.set('state', etat);
  github.searchParams.set('allow_signup', 'true');
  if (url.searchParams.get('choisir') === '1') github.searchParams.set('prompt', 'select_account');
  return Response.redirect(github.toString(), 302);
}

interface CompteGithub {
  id: number;
  login: string;
}

async function compteGithub(code: string, url: URL, env: Env): Promise<{ compte: CompteGithub; acces: string }> {
  const rep = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'lantern-sync' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/v1/connexion/retour`,
    }),
  });
  const jeton = (await rep.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!jeton.access_token) throw new Error(jeton.error_description || 'GitHub a refusé la connexion.');
  const moi = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${jeton.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'lantern-sync',
    },
  });
  const compte = (await moi.json().catch(() => ({}))) as Partial<CompteGithub>;
  if (!moi.ok || typeof compte.id !== 'number' || typeof compte.login !== 'string')
    throw new Error("GitHub n'a pas donné l'identité du compte.");
  return { compte: { id: compte.id, login: compte.login }, acces: jeton.access_token };
}

// L'accès à GitHub n'a servi qu'à lire l'identité : il est révoqué aussitôt.
async function revoquer(acces: string, env: Env): Promise<void> {
  await fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
    method: 'DELETE',
    headers: {
      Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'lantern-sync',
    },
    body: JSON.stringify({ access_token: acces }),
  }).catch(() => {});
}

/** Crée (ou met à jour) le compte et un appareil ; renvoie la clé du PC, ou la raison du blocage. */
async function ouvrirSession(
  env: Env,
  compte: CompteGithub,
  nom: string,
): Promise<{ jeton: string; appareil: string } | { bloque: string }> {
  const quand = maintenant();
  await env.DB.prepare(
    'INSERT INTO comptes (id, login, cree, vu) VALUES (?1, ?2, ?3, ?3) ON CONFLICT (id) DO UPDATE SET login = excluded.login, vu = excluded.vu',
  )
    .bind(compte.id, compte.login, quand)
    .run();
  const ligne = await env.DB.prepare('SELECT bloque FROM comptes WHERE id = ?').bind(compte.id).first<{
    bloque: string | null;
  }>();
  if (ligne?.bloque) return { bloque: ligne.bloque };
  const jeton = aleatoire(32);
  const appareil = aleatoire(9);
  await env.DB.prepare('INSERT INTO appareils (id, compte, nom, jeton, cree, vu) VALUES (?1, ?2, ?3, ?4, ?5, ?5)')
    .bind(appareil, compte.id, nom, await sha256(jeton), quand)
    .run();
  return { jeton, appareil };
}

async function retourConnexion(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const etat = await lireEtat(url.searchParams.get('state'), env.SECRET_ETAT);
  if (!etat)
    return page(
      'Connexion expirée',
      'Cette demande de connexion a expiré ou est invalide : relance-la depuis Lantern.',
    );
  if (url.searchParams.get('error'))
    return page(
      'Connexion annulée',
      "L'autorisation a été refusée sur GitHub. Tu peux relancer la connexion depuis Lantern.",
    );
  const code = url.searchParams.get('code');
  if (!code) return page('Connexion impossible', "GitHub n'a pas renvoyé de code d'autorisation.");
  let compte: CompteGithub;
  try {
    const r = await compteGithub(code, url, env);
    compte = r.compte;
    ctx.waitUntil(revoquer(r.acces, env));
  } catch (e) {
    return page('Connexion impossible', (e as Error).message, 502);
  }
  const session = await ouvrirSession(env, compte, etat.appareil);
  if ('bloque' in session)
    return page('Compte bloqué', `Ce compte ne peut pas utiliser la synchronisation : ${session.bloque}`, 403);
  const echange = aleatoire(24);
  await env.DB.prepare(
    'INSERT INTO connexions (code, nonce, jeton, compte, appareil, expire) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
  )
    .bind(
      await sha256(echange),
      etat.nonce,
      session.jeton,
      compte.id,
      session.appareil,
      new Date(Date.now() + 5 * MINUTE).toISOString(),
    )
    .run();
  const local = new URL(`http://127.0.0.1:${etat.port}/api/compte/retour`);
  local.searchParams.set('code', echange);
  local.searchParams.set('nonce', etat.nonce);
  return Response.redirect(local.toString(), 302);
}

async function echangerCode(req: Request, env: Env): Promise<Response> {
  const corps = (await req.json().catch(() => null)) as { code?: unknown; nonce?: unknown } | null;
  if (!corps || typeof corps.code !== 'string' || !nonceValide(corps.nonce)) return erreur(400, 'Demande invalide.');
  const cle = await sha256(corps.code);
  const ligne = await env.DB.prepare(
    'SELECT c.nonce, c.jeton, c.appareil, c.expire, a.nom, k.id AS compte, k.login FROM connexions c JOIN appareils a ON a.id = c.appareil JOIN comptes k ON k.id = c.compte WHERE c.code = ?',
  )
    .bind(cle)
    .first<{
      nonce: string;
      jeton: string;
      appareil: string;
      expire: string;
      nom: string;
      compte: number;
      login: string;
    }>();
  await env.DB.prepare('DELETE FROM connexions WHERE code = ?').bind(cle).run();
  if (!ligne || !egal(ligne.nonce, corps.nonce) || ligne.expire < maintenant())
    return erreur(400, 'Code de connexion inconnu ou expiré : relance la connexion.');
  return json({
    jeton: ligne.jeton,
    compte: { id: ligne.compte, login: ligne.login },
    appareil: { id: ligne.appareil, nom: ligne.nom },
  });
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
  if (!m) return erreur(401, 'Connexion requise.', { code: 'connexion' });
  const ligne = await env.DB.prepare(
    'SELECT a.id, a.vu, c.id AS compte, c.login, c.quota, c.bloque FROM appareils a JOIN comptes c ON c.id = a.compte WHERE a.jeton = ?',
  )
    .bind(await sha256(m[1]))
    .first<{ id: string; vu: string; compte: number; login: string; quota: number | null; bloque: string | null }>();
  if (!ligne) return erreur(401, 'Ce PC a été déconnecté : reconnecte-toi avec GitHub.', { code: 'connexion' });
  if (ligne.bloque)
    return erreur(403, `Ce compte ne peut plus utiliser la synchronisation : ${ligne.bloque}`, { code: 'bloque' });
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
  if (!objet) return erreur(404, 'Contenu introuvable.');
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
  return erreur(409, 'Ce fichier a changé sur le service depuis la dernière synchronisation de ce PC.', {
    code: 'conflit',
    actuelle: actuel?.empreinte ?? null,
  });
};

async function envoyer(req: Request, url: URL, env: Env, s: Session): Promise<Response> {
  const chemin = url.searchParams.get('chemin');
  const base = url.searchParams.get('base') ?? '';
  const empreinte = url.searchParams.get('empreinte');
  if (!cheminValide(chemin)) return erreur(400, 'Chemin de fichier refusé.');
  if (base && !empreinteValide(base)) return erreur(400, 'Empreinte de base invalide.');
  if (!empreinteValide(empreinte)) return erreur(400, 'Empreinte invalide.');
  const max = Number(env.TAILLE_MAX) || 50 * 1024 ** 2;
  const annoncee = Number(req.headers.get('Content-Length'));
  if (annoncee > max)
    return erreur(413, `Fichier trop gros (${Math.round(max / 1024 ** 2)} Mo au plus).`, { code: 'taille' });

  const actuel = await env.DB.prepare('SELECT empreinte, taille FROM fichiers WHERE compte = ? AND chemin = ?')
    .bind(s.compte, chemin)
    .first<{ empreinte: string | null; taille: number }>();
  if ((actuel?.empreinte ?? '') !== base) return conflit(env, s, chemin);

  const donnees = await req.arrayBuffer();
  if (donnees.byteLength > max)
    return erreur(413, `Fichier trop gros (${Math.round(max / 1024 ** 2)} Mo au plus).`, { code: 'taille' });
  if ((await sha256(donnees)) !== empreinte) return erreur(400, "Le contenu reçu ne correspond pas à l'empreinte.");
  const libre = s.quota - (await utilise(env, s.compte)) + (actuel?.empreinte ? actuel.taille : 0);
  if (donnees.byteLength > libre)
    return erreur(413, "L'espace de synchronisation de ce compte est plein.", { code: 'quota', quota: s.quota });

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
  if (!cheminValide(chemin)) return erreur(400, 'Chemin de fichier refusé.');
  if (!empreinteValide(base)) return erreur(400, 'Empreinte de base invalide.');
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
  if (!cheminValide(corps?.chemin)) return erreur(400, 'Chemin de fichier refusé.');
  const ligne = await env.DB.prepare(
    'SELECT f.ancienne, c.taille FROM fichiers f JOIN contenus c ON c.compte = f.compte AND c.empreinte = f.ancienne WHERE f.compte = ? AND f.chemin = ? AND f.empreinte IS NULL',
  )
    .bind(s.compte, corps.chemin)
    .first<{ ancienne: string; taille: number }>();
  if (!ligne) return erreur(404, "Ce fichier n'est plus dans la corbeille.");
  if (ligne.taille > s.quota - (await utilise(env, s.compte)))
    return erreur(413, "L'espace de synchronisation de ce compte est plein.", { code: 'quota', quota: s.quota });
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
  if (!estAdmin(req, env)) return erreur(401, 'Accès refusé.');
  if (chemin === '/v1/admin/comptes' && req.method === 'GET') {
    const lignes = await env.DB.prepare(
      `SELECT c.id, c.login, c.cree, c.vu, c.quota, c.bloque,
         (SELECT COALESCE(SUM(taille), 0) FROM fichiers f WHERE f.compte = c.id AND f.empreinte IS NOT NULL) AS utilise,
         (SELECT COUNT(*) FROM appareils a WHERE a.compte = c.id) AS appareils
       FROM comptes c ORDER BY c.vu DESC`,
    ).all();
    return json({ quotaDefaut: Number(env.QUOTA_DEFAUT), comptes: lignes.results });
  }
  const m = chemin.match(/^\/v1\/admin\/comptes\/(\d+)$/);
  if (m && req.method === 'POST') {
    const corps = (await req.json().catch(() => null)) as { bloque?: unknown; quota?: unknown } | null;
    if (!corps) return erreur(400, 'JSON attendu.');
    const id = Number(m[1]);
    if (corps.bloque !== undefined) {
      if (corps.bloque !== null && typeof corps.bloque !== 'string') return erreur(400, 'bloque : texte ou null.');
      await env.DB.prepare('UPDATE comptes SET bloque = ? WHERE id = ?')
        .bind(corps.bloque ? String(corps.bloque).slice(0, 300) : null, id)
        .run();
    }
    if (corps.quota !== undefined) {
      if (corps.quota !== null && !(Number.isInteger(corps.quota) && (corps.quota as number) >= 0))
        return erreur(400, 'quota : nombre entier d’octets ou null.');
      await env.DB.prepare('UPDATE comptes SET quota = ? WHERE id = ?').bind(corps.quota, id).run();
    }
    const ligne = await env.DB.prepare('SELECT id, login, quota, bloque FROM comptes WHERE id = ?').bind(id).first();
    return ligne ? json(ligne) : erreur(404, 'Compte inconnu.');
  }
  return erreur(404, 'Adresse inconnue.');
}

// ----- Essais (wrangler dev seulement) -----

async function connexionEssai(url: URL, env: Env): Promise<Response> {
  const id = Number(url.searchParams.get('id'));
  const login = url.searchParams.get('login') || `essai-${id}`;
  if (!Number.isInteger(id) || id <= 0) return erreur(400, 'id attendu.');
  const r = await ouvrirSession(env, { id, login }, nomAppareil(url.searchParams.get('appareil')));
  if ('bloque' in r) return erreur(403, r.bloque);
  return json({ jeton: r.jeton, compte: { id, login }, appareil: { id: r.appareil } });
}

// ----- Aiguillage -----

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const chemin = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (chemin === '/' || chemin === '/v1/sante')
        return json({ service: 'lantern-sync', version: VERSION, ok: true });
      if (chemin === '/v1/connexion' && req.method === 'GET') return demarrerConnexion(url, env);
      if (chemin === '/v1/connexion/retour' && req.method === 'GET') return retourConnexion(url, env, ctx);
      if (chemin === '/v1/connexion/echange' && req.method === 'POST') return echangerCode(req, env);
      // ESSAI n'est défini que dans .dev.vars (wrangler dev), jamais en production.
      if (chemin === '/v1/essai/connexion' && env.ESSAI === '1') return connexionEssai(url, env);
      if (chemin.startsWith('/v1/admin/')) return admin(req, chemin, env);

      const s = await session(req, env);
      if (s instanceof Response) return s;
      if (chemin === '/v1/compte' && req.method === 'GET') return infosCompte(env, s);
      if (chemin === '/v1/deconnexion' && req.method === 'POST') {
        await env.DB.prepare('DELETE FROM appareils WHERE id = ?').bind(s.appareil).run();
        return json({ ok: true });
      }
      const appareil = chemin.match(/^\/v1\/appareils\/([A-Za-z0-9_-]+)$/);
      if (appareil && req.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM appareils WHERE id = ? AND compte = ?').bind(appareil[1], s.compte).run();
        return infosCompte(env, s);
      }
      if (chemin === '/v1/changements' && req.method === 'GET') return changements(url, env, s);
      const c = chemin.match(/^\/v1\/contenus\/([0-9a-f]{64})$/);
      if (c && req.method === 'GET') return contenu(c[1], env, s);
      if (chemin === '/v1/fichiers' && req.method === 'PUT') return envoyer(req, url, env, s);
      if (chemin === '/v1/fichiers' && req.method === 'DELETE') return supprimer(url, env, s);
      if (chemin === '/v1/corbeille' && req.method === 'GET') return corbeille(env, s);
      if (chemin === '/v1/corbeille' && req.method === 'POST') return recuperer(req, env, s);
      return erreur(404, 'Adresse inconnue.');
    } catch (e) {
      console.error(e);
      return erreur(500, 'Erreur du service de synchronisation.');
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
