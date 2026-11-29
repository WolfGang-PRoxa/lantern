[English](README.md)

# Service de synchronisation de Lantern

Le service qui fait passer les livres d'un utilisateur d'un PC à l'autre : un Worker Cloudflare (`lantern-sync`) sur `lantern.romainpiau.dev`, avec un bucket R2 pour les fichiers et une base D1 pour les comptes, les appareils et l'index des fichiers. Le côté Lantern est dans `src/server/cloudsync.mjs` (moteur de synchronisation) et `src/server/sync.mjs` (compte, boucle, état).

## Fonctionnement

- **Connexion avec GitHub** : Lantern ouvre `/v1/connexion` dans le navigateur, qui envoie l'utilisateur sur la page d'autorisation de GitHub (OAuth App, sans aucune permission : seule l'identité du compte est lue, et le jeton GitHub est révoqué aussitôt). GitHub revient sur `/v1/connexion/retour`, qui redirige vers le serveur local de Lantern (`http://127.0.0.1:<port>/api/compte/retour`) avec un code à usage unique. Lantern l'échange (`POST /v1/connexion/echange`) contre la clé du PC. Le service ne garde qu'une empreinte SHA-256 de cette clé ; le PC la garde dans `%APPDATA%\Lantern\compte.json`, chiffrée par Windows.
- **Fichiers** : chaque fichier de `books/<livre>/…` est rangé dans R2 sous son empreinte SHA-256 (`c/<compte>/<empreinte>`), et D1 tient l'index (chemin, empreinte, taille, version). Chaque changement fait avancer la version du compte ; un PC demande les changements depuis la dernière version qu'il a vue (`GET /v1/changements?depuis=N`).
- **Jamais d'écrasement par erreur** : un envoi (`PUT /v1/fichiers`) ou une suppression donne l'empreinte dont le PC est parti (`base`). Si le fichier a changé sur le service entre-temps, la réponse est `409` avec l'empreinte actuelle, et Lantern traite le conflit (la version du PC est gardée, l'autre est enregistrée dans `conflits/`).
- **Corbeille** : un fichier supprimé reste récupérable 30 jours (`GET`/`POST /v1/corbeille`). Chaque nuit (cron), les contenus inutilisés depuis plus de 30 jours sont retirés de R2 et de D1.
- **Limites** : 1 Go par compte par défaut (`QUOTA_DEFAUT`), 50 Mo par fichier (`TAILLE_MAX`). Un compte peut être bloqué ou recevoir un autre quota (voir « Administration »).

## Déploiement

Prérequis : un compte Cloudflare où la zone `romainpiau.dev` est configurée, et Node.js 22.

1. **OAuth App GitHub** (github.com › Settings › Developer settings › OAuth Apps › New OAuth App) :
   - Application name : `Lantern`
   - Homepage URL : `https://lantern.romainpiau.dev`
   - Authorization callback URL : `https://lantern.romainpiau.dev/v1/connexion/retour`

   Copier le **Client ID** dans `wrangler.toml` (`GITHUB_CLIENT_ID`), puis générer un **client secret** (utilisé à l'étape 5).

2. Dépendances et connexion à Cloudflare :

   ```sh
   cd cloudflare
   npm ci
   npx wrangler login
   ```

3. Stockage :

   ```sh
   npx wrangler r2 bucket create lantern-livres
   npx wrangler d1 create lantern-sync
   ```

   Copier le `database_id` affiché par la seconde commande dans `wrangler.toml`.

4. Tables de la base : `npm run migrer` (applique `migrations/` à la base D1).

5. Secrets (chaque commande demande la valeur) :

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET   # le client secret de l'OAuth App
   npx wrangler secret put SECRET_ETAT            # une longue valeur aléatoire
   npx wrangler secret put ADMIN_JETON            # une autre longue valeur aléatoire, pour l'administration
   ```

   Une valeur aléatoire : `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

6. `npm run deploy`. Le domaine `lantern.romainpiau.dev` est créé avec.

7. Vérification : `https://lantern.romainpiau.dev/v1/sante` répond `{"service":"lantern-sync",…,"ok":true}`.

## Administration

Avec le secret `ADMIN_JETON` :

```sh
# Comptes, espace utilisé et nombre de PC
curl -H "Authorization: Bearer $ADMIN_JETON" https://lantern.romainpiau.dev/v1/admin/comptes
# Bloquer un compte (null le débloque)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"bloque":"Raison affichée dans Lantern"}' https://lantern.romainpiau.dev/v1/admin/comptes/<id GitHub>
# Autre quota, en octets (null : retour au quota par défaut)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"quota":5368709120}' https://lantern.romainpiau.dev/v1/admin/comptes/<id GitHub>
```

## Développement

```sh
cd cloudflare
npm ci
npx wrangler d1 migrations apply lantern-sync --local
npm run dev          # service local sur http://localhost:8787
npm run typecheck
npm test
```

Pour les essais en local, un fichier `.dev.vars` (jamais commité) donne les secrets et active la connexion d'essai sans GitHub (`ESSAI=1`, route `/v1/essai/connexion?id=<n>`, qui n'existe que là) :

```ini
ESSAI=1
SECRET_ETAT=une-valeur-locale
ADMIN_JETON=une-valeur-locale
GITHUB_CLIENT_SECRET=inutilise
```

Lantern parle à une autre adresse avec `LANTERN_SYNC_URL` (par exemple `http://localhost:8787`). Le test de bout en bout `test/cloudsync-service.test.mjs` (à la racine du dépôt) tourne contre un service local quand `LANTERN_SYNC_TEST_URL` est défini.
