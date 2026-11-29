[Français](README.fr.md)

# Lantern sync service

The service that carries a user's books from one PC to another: a Cloudflare Worker (`lantern-sync`) on `lantern.romainpiau.dev`, with an R2 bucket for the files and a D1 database for accounts, devices and the file index. Lantern's side is in `src/server/cloudsync.mjs` (sync engine) and `src/server/sync.mjs` (account, loop, status).

## How it works

- **Sign-in with GitHub**: Lantern opens `/v1/connexion` in the browser, which sends the user to GitHub's authorization page (OAuth App, no scope: only the account's identity is read, and the GitHub token is revoked right away). GitHub comes back to `/v1/connexion/retour`, which redirects to Lantern's local server (`http://127.0.0.1:<port>/api/compte/retour`) with a one-time code. Lantern exchanges it (`POST /v1/connexion/echange`) for the PC's key. The service only stores a SHA-256 hash of that key; the PC keeps it in `%APPDATA%\Lantern\compte.json`, encrypted by Windows.
- **Files**: each file under `books/<book>/…` is stored in R2 under its SHA-256 hash (`c/<account>/<hash>`), and D1 keeps the index (path, hash, size, version). Each change bumps the account's version; a PC asks for the changes since the last version it saw (`GET /v1/changements?depuis=N`).
- **No overwrite by mistake**: an upload (`PUT /v1/fichiers`) or a deletion gives the hash the PC started from (`base`). If the file changed on the service in the meantime, the answer is `409` with the current hash, and Lantern handles the conflict (the PC's version is kept, the other is saved in `conflits/`).
- **Trash**: a deleted file stays recoverable for 30 days (`GET`/`POST /v1/corbeille`). Every night (cron), unused content older than 30 days is removed from R2 and D1.
- **Limits**: 1 GB per account by default (`QUOTA_DEFAUT`), 50 MB per file (`TAILLE_MAX`). An account can be blocked or given another quota (see "Administration").

## Deployment

Requirements: a Cloudflare account where the `romainpiau.dev` zone is set up, and Node.js 22.

1. **GitHub OAuth App** (github.com › Settings › Developer settings › OAuth Apps › New OAuth App):
   - Application name: `Lantern`
   - Homepage URL: `https://lantern.romainpiau.dev`
   - Authorization callback URL: `https://lantern.romainpiau.dev/v1/connexion/retour`

   Copy the **Client ID** into `wrangler.toml` (`GITHUB_CLIENT_ID`), then generate a **client secret** (used in step 5).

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

4. Database tables: `npm run migrer` (applies `migrations/` to the D1 database).

5. Secrets (each command asks for the value):

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET   # the OAuth App's client secret
   npx wrangler secret put SECRET_ETAT            # a long random value
   npx wrangler secret put ADMIN_JETON            # another long random value, for the administration routes
   ```

   A random value: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

6. `npm run deploy`. The `lantern.romainpiau.dev` custom domain is created with it.

7. Check: `https://lantern.romainpiau.dev/v1/sante` answers `{"service":"lantern-sync",…,"ok":true}`.

## Administration

With the `ADMIN_JETON` secret:

```sh
# Accounts, space used and number of PCs
curl -H "Authorization: Bearer $ADMIN_JETON" https://lantern.romainpiau.dev/v1/admin/comptes
# Block an account (null unblocks it)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"bloque":"Reason shown in Lantern"}' https://lantern.romainpiau.dev/v1/admin/comptes/<GitHub id>
# Another quota, in bytes (null: back to the default)
curl -X POST -H "Authorization: Bearer $ADMIN_JETON" -H "Content-Type: application/json" \
  -d '{"quota":5368709120}' https://lantern.romainpiau.dev/v1/admin/comptes/<GitHub id>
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

For local tests, a `.dev.vars` file (never committed) gives the secrets and turns on test sign-in without GitHub (`ESSAI=1`, route `/v1/essai/connexion?id=<n>`, which only exists there):

```ini
ESSAI=1
SECRET_ETAT=a-local-value
ADMIN_JETON=a-local-value
GITHUB_CLIENT_SECRET=unused
```

Lantern talks to another address with `LANTERN_SYNC_URL` (for example `http://localhost:8787`). The end-to-end test `test/cloudsync-service.test.mjs` (at the repository root) runs against a local service when `LANTERN_SYNC_TEST_URL` is set.
