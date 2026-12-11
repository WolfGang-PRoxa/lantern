[English](README.md)

# Service de synchronisation de Lantern

Le service qui fait passer les livres d'un utilisateur d'un PC à l'autre : un Worker Cloudflare (`lantern-sync`) sur `lantern.romainpiau.dev`, avec un bucket R2 pour les fichiers et une base D1 pour les comptes, les appareils et l'index des fichiers. Le côté Lantern est dans `src/server/cloudsync.mjs` (moteur de synchronisation) et `src/server/sync.mjs` (compte, boucle, état).

## Fonctionnement

- **Connexion avec GitHub ou Google** : Lantern ouvre `/v1/auth/login?fournisseur=github|google` dans le navigateur, qui envoie l'utilisateur sur la page d'autorisation du fournisseur (OAuth App GitHub sans aucune permission, ou client OAuth Google limité à `openid email` : seule l'identité du compte est lue, et l'accès obtenu est révoqué aussitôt). Le fournisseur revient sur `/v1/auth/callback` (GitHub) ou `/v1/auth/callback/google`, qui redirige vers le serveur local de Lantern (`http://127.0.0.1:<port>/api/compte/retour`) avec un code à usage unique. Lantern l'échange (`POST /v1/auth/exchange`) contre la clé du PC. Le service ne garde qu'une empreinte SHA-256 de cette clé ; le PC la garde dans `%APPDATA%\Lantern\compte.json`, chiffrée par Windows.
- **Un compte, plusieurs identités** : un compte peut être joint par un compte GitHub et par un compte Google (table `identites`, « github:<numéro> » ou « google:<sub> »). Dans Lantern, « Ajouter un compte Google/GitHub » (`POST /v1/auth/link`) rattache une autre identité au compte du PC connecté ; `DELETE /v1/identities/:id` en retire une, jamais la dernière. Pas de fusion automatique par adresse e-mail. Si l'identité ajoutée mène déjà à un compte qui n'a jamais eu de fichier, ce compte est fondu dans celui du PC ; s'il a des livres, l'ajout est refusé. Les comptes créés avant la 1.1.0 gardent leur numéro (celui du compte GitHub) ; les suivants reçoivent un numéro négatif.
- **Fichiers** : chaque fichier de `books/<livre>/…` est rangé dans R2 sous son empreinte SHA-256 (`c/<compte>/<empreinte>`), et D1 tient l'index (chemin, empreinte, taille, version). Chaque changement fait avancer la version du compte ; un PC demande les changements depuis la dernière version qu'il a vue (`GET /v1/changes?depuis=N`).
- **Jamais d'écrasement par erreur** : un envoi (`PUT /v1/files`) ou une suppression donne l'empreinte dont le PC est parti (`base`). Si le fichier a changé sur le service entre-temps, la réponse est `409` avec l'empreinte actuelle, et Lantern traite le conflit (la version du PC est gardée, l'autre est enregistrée dans `conflits/`).
- **Corbeille** : un fichier supprimé reste récupérable 30 jours (`GET`/`POST /v1/trash`). Chaque nuit (cron), les contenus inutilisés depuis plus de 30 jours sont retirés de R2 et de D1.
- **Pages et messages** : la page d'accueil (`/`) et les règles de confidentialité (`/privacy`) sont en anglais, avec une version française sur `/fr` et `/fr/privacy`. Les pages de connexion et les messages d'erreur (`erreur`) sont en anglais ; Lantern affiche son propre texte, dans la langue de l'interface, pour les erreurs qui ont un `code` (depuis le service 1.2.0).
- **Limites** : 1 Go par compte par défaut (`QUOTA_DEFAUT`), 50 Mo par fichier (`TAILLE_MAX`). Un compte peut être bloqué ou recevoir un autre quota (voir « Administration »).

## Déploiement

Prérequis : un compte Cloudflare où la zone `romainpiau.dev` est configurée, et Node.js 22.

1. **OAuth App GitHub** (github.com › Settings › Developer settings › OAuth Apps › New OAuth App) :
   - Application name : `Lantern`
   - Homepage URL : `https://lantern.romainpiau.dev`
   - Authorization callback URL : `https://lantern.romainpiau.dev/v1/auth/callback`

   Copier le **Client ID** dans `wrangler.toml` (`GITHUB_CLIENT_ID`), puis générer un **client secret** (utilisé à l'étape 5).

   **Client OAuth Google** (console.cloud.google.com, projet « Lantern » › Google Auth Platform) : écran de consentement (nom Lantern, audience Externe, page de confidentialité `https://lantern.romainpiau.dev/privacy`), puis Clients › Créer un client › Application Web, avec l'URI de redirection `https://lantern.romainpiau.dev/v1/auth/callback/google`. Copier l'**ID client** dans `wrangler.toml` (`GOOGLE_CLIENT_ID`) et garder le **code secret** pour l'étape 5. Une fois le service déployé (page `/privacy` en ligne), publier l'application (Audience › Publier l'application) pour que tout compte Google puisse se connecter.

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

4. Tables de la base : `npm run migrer` (applique `migrations/` à la base D1). À refaire avant de déployer une version qui ajoute une migration (la 1.1.0 ajoute `0002_identites.sql`).

5. Secrets (chaque commande demande la valeur) :

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET   # le client secret de l'OAuth App
   npx wrangler secret put GOOGLE_CLIENT_SECRET   # le code secret du client OAuth Google
   npx wrangler secret put SECRET_ETAT            # une longue valeur aléatoire
   npx wrangler secret put ADMIN_JETON            # une autre longue valeur aléatoire, pour l'administration
   ```

   Une valeur aléatoire : `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

6. `npm run deploy`. Le domaine `lantern.romainpiau.dev` est créé avec.

7. Vérification : `https://lantern.romainpiau.dev/v1/health` répond `{"service":"lantern-sync",…,"ok":true,"fournisseurs":["github","google"]}` (un fournisseur sans son secret n'apparaît pas).

## Administration

Avec le secret `ADMIN_JETON` :

```sh
# Comptes, identités, espace utilisé et nombre de PC
curl -H "Authorization: Bearer $ADMIN_JETON" https://lantern.romainpiau.dev/v1/admin/accounts
# Bloquer un compte (null le débloque)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"bloque":"Raison affichée dans Lantern"}' https://lantern.romainpiau.dev/v1/admin/accounts/<numéro du compte>
# Autre quota, en octets (null : retour au quota par défaut)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"quota":5368709120}' https://lantern.romainpiau.dev/v1/admin/accounts/<numéro du compte>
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

Pour les essais en local, un fichier `.dev.vars` (jamais commité) donne les secrets et active la connexion d'essai (`ESSAI=1`, qui n'existe que là) : un fournisseur sans secret connecte un compte d'essai sans quitter le service (`/v1/auth/login?fournisseur=google&…&essai=<n>`), et `/v1/test/login?fournisseur=github|google&id=<n>` ouvre une session directement :

```ini
ESSAI=1
SECRET_ETAT=une-valeur-locale
ADMIN_JETON=une-valeur-locale
GITHUB_CLIENT_SECRET=inutilise
```

Lantern parle à une autre adresse avec `LANTERN_SYNC_URL` (par exemple `http://localhost:8787`). Le test de bout en bout `test/cloudsync-service.test.mjs` (à la racine du dépôt) tourne contre un service local quand `LANTERN_SYNC_TEST_URL` est défini.
