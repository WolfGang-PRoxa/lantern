[Français](README.fr.md)

# Lantern sync service

The service that carries a user's books from one PC to another: a Cloudflare Worker (`lantern-sync`) on `lantern.romainpiau.dev`, with an R2 bucket for the files and a D1 database for accounts, devices and the file index. Lantern's side is in `src/server/cloudsync.mjs` (sync engine) and `src/server/sync.mjs` (account, loop, status).

## How it works

- **Sign-in with GitHub or Google**: Lantern opens `/v1/auth/login?fournisseur=github|google` in the browser, which sends the user to the provider's authorization page (GitHub OAuth App with no scope, or Google OAuth client limited to `openid email`: only the account's identity is read, and the access obtained is revoked right away). The provider comes back to `/v1/auth/callback` (GitHub) or `/v1/auth/callback/google`, which redirects to Lantern's local server (`http://127.0.0.1:<port>/api/compte/retour`) with a one-time code. Lantern exchanges it (`POST /v1/auth/exchange`) for the PC's key. The service only stores a SHA-256 hash of that key; the PC keeps it in `%APPDATA%\Lantern\compte.json`, encrypted by Windows.
- **One account, several identities**: an account can be reached with a GitHub account and a Google account (`identites` table, `github:<number>` or `google:<sub>`). In Lantern, "Add a Google/GitHub account" (`POST /v1/auth/link`) links another identity to the connected PC's account; `DELETE /v1/identities/:id` removes one, never the last. No automatic merge by email address. If the added identity already leads to an account that never had a file, that account is merged into the PC's account; if it has books, the link is refused. Accounts created before 1.1.0 keep their number (the GitHub account's); later ones get a negative number.
- **Files**: each file under `books/<book>/…` is stored in R2 under its SHA-256 hash (`c/<account>/<hash>`), and D1 keeps the index (path, hash, size, version). Each change bumps the account's version; a PC asks for the changes since the last version it saw (`GET /v1/changes?depuis=N`).
- **No overwrite by mistake**: an upload (`PUT /v1/files`) or a deletion gives the hash the PC started from (`base`). If the file changed on the service in the meantime, the answer is `409` with the current hash, and Lantern handles the conflict (the PC's version is kept, the other is saved in `conflits/`).
- **Trash**: a deleted file stays recoverable for 30 days (`GET`/`POST /v1/trash`). Every night (cron), unused content older than 30 days is removed from R2 and D1.
- **Pages and messages**: the home page (`/`) and the privacy policy (`/privacy`) are in English, with a French version at `/fr` and `/fr/privacy`. Sign-in pages and error messages (`erreur`) are in English; Lantern shows its own text, in the interface language, for errors that carry a `code` (since service 1.2.0).
- **Limits**: 1 GB per account by default (`QUOTA_DEFAUT`), 50 MB per file (`TAILLE_MAX`). An account can be blocked or given another quota (see "Administration").

## Deployment

Requirements: a Cloudflare account where the `romainpiau.dev` zone is set up, and Node.js 22.

1. **GitHub OAuth App** (github.com › Settings › Developer settings › OAuth Apps › New OAuth App):
   - Application name: `Lantern`
   - Homepage URL: `https://lantern.romainpiau.dev`
   - Authorization callback URL: `https://lantern.romainpiau.dev/v1/auth/callback`

   Copy the **Client ID** into `wrangler.toml` (`GITHUB_CLIENT_ID`), then generate a **client secret** (used in step 5).

   **Google OAuth client** (console.cloud.google.com, "Lantern" project › Google Auth Platform): consent screen (name Lantern, External audience, privacy page `https://lantern.romainpiau.dev/privacy`), then Clients › Create client › Web application, with the redirect URI `https://lantern.romainpiau.dev/v1/auth/callback/google`. Copy the **client ID** into `wrangler.toml` (`GOOGLE_CLIENT_ID`) and keep the **client secret** for step 5. Once the service is deployed (`/privacy` online), publish the app (Audience › Publish app) so any Google account can sign in.

2. Dependencies and Cloudflare sign-in:

   ```sh
   cd cloudflare
   npm ci
   npx wrangler login
   ```

3. Storage:

   ```sh
   npx wrangler r2 bucket create lantern-livres
   npx wrangler d1 create lantern-sync
   ```

   Copy the `database_id` printed by the second command into `wrangler.toml`.

4. Database tables: `npm run migrer` (applies `migrations/` to the D1 database). Run it again before deploying a version that adds a migration (1.1.0 adds `0002_identites.sql`).

5. Secrets (each command asks for the value):

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET   # the OAuth App's client secret
   npx wrangler secret put GOOGLE_CLIENT_SECRET   # the Google OAuth client's secret
   npx wrangler secret put SECRET_ETAT            # a long random value
   npx wrangler secret put ADMIN_JETON            # another long random value, for the administration routes
   ```

   A random value: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

6. `npm run deploy`. The `lantern.romainpiau.dev` custom domain is created with it.

7. Check: `https://lantern.romainpiau.dev/v1/health` answers `{"service":"lantern-sync",…,"ok":true,"fournisseurs":["github","google"]}` (a provider without its secret is left out).

## Administration

With the `ADMIN_JETON` secret:

```sh
# Accounts, space used and number of PCs
curl -H "Authorization: Bearer $ADMIN_JETON" https://lantern.romainpiau.dev/v1/admin/accounts
# Block an account (null unblocks it)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"bloque":"Reason shown in Lantern"}' https://lantern.romainpiau.dev/v1/admin/accounts/<account number>
# Another quota, in bytes (null: back to the default)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"quota":5368709120}' https://lantern.romainpiau.dev/v1/admin/accounts/<account number>
```

## Development

```sh
cd cloudflare
npm ci
npx wrangler d1 migrations apply lantern-sync --local
npm run dev          # local service on http://localhost:8787
npm run typecheck
npm test
```

For local tests, a `.dev.vars` file (never committed) gives the secrets and turns on test sign-in (`ESSAI=1`, which only exists there): a provider without a secret signs in a test account without leaving the service (`/v1/auth/login?fournisseur=google&…&essai=<n>`), and `/v1/test/login?fournisseur=github|google&id=<n>` opens a session directly:

```ini
ESSAI=1
SECRET_ETAT=a-local-value
ADMIN_JETON=a-local-value
GITHUB_CLIENT_SECRET=unused
```

Lantern talks to another address with `LANTERN_SYNC_URL` (for example `http://localhost:8787`). The end-to-end test `test/cloudsync-service.test.mjs` (at the repository root) runs against a local service when `LANTERN_SYNC_TEST_URL` is set.
