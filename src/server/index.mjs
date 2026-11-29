import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {
  ROOT,
  listBooks,
  getBook,
  listLicenses,
  saveLicense,
  saveChapter,
  getBible,
  getStoryboard,
  saveStoryboard,
  addShotImage,
  deleteShotImage,
  imagesDir,
  bookDir,
  saveStyle,
  saveDecorImage,
  createBook,
  saveDetails,
  addChapter,
  renameChapter,
} from './library.mjs';
import { readImport } from './importers.mjs';
import { referenceChapters, markReviewed } from './review.mjs';
import {
  readSettings,
  writeSettingsPatch,
  recordUpdate,
  getAutostart,
  setAutostart,
  githubAccess,
  githubSignIn,
  githubSignOut,
} from './settings.mjs';
import { updateLantern, currentVersion } from './update.mjs';
import { readPrefs, updatePrefs } from './prefs.mjs';
import {
  syncBooks,
  syncView,
  syncIdle,
  startSyncLoop,
  syncModeOf,
  applySyncMode,
  driveSuggestions,
  initDataLocation,
  beginOwnWrite,
  setServerPort,
  startSignIn,
  completeSignIn,
  accountView,
  signOut,
  removeDevice,
  trashView,
  restoreFromTrash,
} from './sync.mjs';
import { dataGeneration } from './paths.mjs';
import { changeDataFolder, dataIdle, locationView, openDataFolder } from './datafolder.mjs';

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res))
    .then((data) => res.json(data))
    .catch(next);

// hooks.mode : 'desktop' (fenêtre Electron) ou 'browser'.
// hooks.restart() : relance Lantern pour charger le nouveau code ; hooks.onUpdated(result) : informe le lanceur.
// Le serveur n'écoute que sur ce PC (127.0.0.1). Une page web peut pourtant faire pointer son propre nom de domaine
// vers 127.0.0.1 (« DNS rebinding ») : les requêtes qui n'arrivent pas sous le nom localhost ou 127.0.0.1 sont donc
// refusées, ainsi que les écritures venues d'une autre origine.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const hostnameOf = (value) => {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname;
  } catch {
    return '';
  }
};
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function localOnly(req, res, next) {
  if (!LOCAL_HOSTS.has(hostnameOf(req.headers.host || ''))) return res.status(403).type('text').send('Accès refusé.');
  const origin = req.headers.origin;
  if (!SAFE_METHODS.has(req.method) && origin !== undefined && !LOCAL_HOSTS.has(hostnameOf(origin)))
    return res.status(403).json({ error: 'Requête refusée : elle ne vient pas de Lantern.' });
  next();
}

// En-têtes de sécurité : la page ne charge que ses propres fichiers (aucun script extérieur ou en ligne),
// ne peut pas être affichée dans un cadre et n'envoie pas son adresse aux sites ouverts.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

export function createApp(hooks = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(localOnly);
  app.use(securityHeaders);
  app.use(express.json({ limit: '20mb' }));
  const mode = hooks.mode || 'browser';

  // Écritures dans les livres : elles attendent la fin d'une synchronisation en cours, et sont refusées si
  // l'interface travaille sur des données plus anciennes que celles arrivées d'un autre PC (elle se recharge alors).
  app.use('/api/books', async (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    await syncIdle().catch(() => {});
    await dataIdle().catch(() => {});
    const seen = Number(req.headers['x-lantern-data']);
    if (seen && seen !== dataGeneration())
      return res.status(409).json({
        error: "Des modifications venues d'un autre PC viennent d'arriver : les livres sont rechargés.",
        code: 'DATA_CHANGED',
      });
    const done = beginOwnWrite();
    res.on('close', done);
    next();
  });

  app.get(
    '/api/books',
    wrap(() => listBooks()),
  );

  // Écritures : seules les requêtes JSON envoyées par l'interface sont acceptées (une page web tierce ne peut pas en forger).
  const jsonOnly = (req, res, next) =>
    req.is('application/json') ? next() : res.status(415).json({ error: 'Requête JSON attendue.' });
  // Nouveau livre : vierge, ou à partir du texte d'un fichier importé (lu d'abord par /api/import).
  app.post(
    '/api/books',
    jsonOnly,
    wrap((req) => createBook(req.body || {})),
  );
  app.post(
    '/api/import',
    express.raw({ type: 'application/octet-stream', limit: '60mb' }),
    wrap((req) => readImport(req.body, decodeURIComponent(req.headers['x-filename'] || ''))),
  );
  // État de la synchronisation (barre du haut, toutes les 20 secondes) et synchronisation demandée à la main.
  app.get(
    '/api/sync',
    wrap(() => syncView()),
  );
  app.post(
    '/api/sync',
    jsonOnly,
    wrap(() => syncBooks({ manual: true })),
  );

  // Compte de synchronisation (service de Lantern, connexion avec GitHub dans le navigateur).
  app.get(
    '/api/compte',
    wrap(() => accountView()),
  );
  app.post(
    '/api/compte/connexion',
    jsonOnly,
    wrap((req) => startSignIn({ choose: req.body?.choose === true })),
  );
  // Retour du navigateur après l'autorisation sur GitHub (redirigé par le service vers ce serveur local).
  app.get('/api/compte/retour', async (req, res) => {
    const pageFor = (title, text, ok) =>
      `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Lantern</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1116;color:#dce6ec;font:16px system-ui,'Segoe UI',sans-serif}main{max-width:32rem;padding:24px}h1{color:${ok ? '#e8a948' : '#e57373'};font-size:1.3rem}</style><main><h1>${title}</h1><p>${text}</p></main></html>`;
    const escape = (t) =>
      String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    try {
      const compte = await completeSignIn(req.query.code, req.query.nonce);
      res
        .type('html')
        .send(
          pageFor(
            'Lantern est connecté',
            `Compte GitHub : ${escape(compte.login)}. Tes livres se synchronisent ; tu peux fermer cet onglet et revenir dans Lantern.`,
            true,
          ),
        );
    } catch (err) {
      res
        .status(err.status || 400)
        .type('html')
        .send(pageFor('Connexion impossible', `${escape(err.message)} Reviens dans Lantern pour réessayer.`, false));
    }
  });
  app.post(
    '/api/compte/deconnexion',
    jsonOnly,
    wrap(() => signOut()),
  );
  app.delete(
    '/api/compte/appareils/:id',
    wrap((req) => removeDevice(req.params.id)),
  );
  // Corbeille du service : fichiers supprimés depuis moins de 30 jours.
  app.get(
    '/api/corbeille',
    wrap(() => trashView()),
  );
  app.post(
    '/api/corbeille',
    jsonOnly,
    wrap((req) => restoreFromTrash(req.body?.chemin)),
  );
  // Changement du dossier des données (Paramètres) : les livres y sont déplacés.
  app.put(
    '/api/data-folder',
    jsonOnly,
    wrap(async (req) => {
      await changeDataFolder(req.body?.folder ?? null, { waitFor: () => syncIdle().catch(() => {}) });
      return settingsView();
    }),
  );
  // Ouvre le dossier des données dans l'explorateur de fichiers (Paramètres).
  app.post(
    '/api/data-folder/open',
    jsonOnly,
    wrap(() => openDataFolder({ opener: hooks.openFolder })),
  );
  // Choix d'un dossier (Google Drive, dossier des données) avec la fenêtre de Windows (application de bureau seulement).
  app.post(
    '/api/drive/pick',
    jsonOnly,
    wrap(async (req) => {
      if (typeof hooks.pickFolder !== 'function')
        throw Object.assign(new Error('Indique le chemin du dossier.'), { status: 409 });
      return { folder: (await hooks.pickFolder(req.body?.purpose === 'data' ? 'data' : 'drive')) || null };
    }),
  );
  // Paramètres de ce PC : mises à jour, synchronisation, démarrage avec Windows, accès à GitHub.
  const settingsView = async () => {
    const [settings, autostart, version] = await Promise.all([readSettings(), getAutostart(), currentVersion()]);
    return {
      autoUpdate: settings.autoUpdate,
      syncBooks: settings.syncBooks,
      syncMode: syncModeOf(settings),
      driveFolder: settings.driveFolder || null,
      driveSuggestions: await driveSuggestions(),
      // Dossier des données (copie des livres), hors du dossier de l'installation.
      dataFolder: locationView(),
      canPickFolder: typeof hooks.pickFolder === 'function',
      sync: syncView(),
      lastCheck: settings.lastCheck || null,
      lastUpdate: settings.lastUpdate || null,
      autostart,
      version,
      mode,
      canRestart: typeof hooks.restart === 'function',
    };
  };
  app.get('/api/settings', wrap(settingsView));
  app.put(
    '/api/settings',
    jsonOnly,
    wrap(async (req) => {
      const { autoUpdate, autostart, syncBooks: sync, syncMode, driveFolder } = req.body || {};
      if (typeof autoUpdate === 'boolean') {
        await writeSettingsPatch({ autoUpdate });
      }
      if (typeof sync === 'boolean') {
        await writeSettingsPatch({ syncBooks: sync, syncMode: sync ? 'cloud' : 'off' });
        await applySyncMode(sync ? 'cloud' : 'off');
        if (sync) await syncBooks();
      }
      if (['cloud', 'drive', 'off'].includes(syncMode)) {
        // Le dossier est vérifié (et les livres copiés) avant d'enregistrer le choix.
        const { folder } = await applySyncMode(syncMode, driveFolder);
        await writeSettingsPatch(
          syncMode === 'drive'
            ? { syncMode, driveFolder: folder, syncBooks: true }
            : { syncMode, syncBooks: syncMode === 'cloud' },
        );
        if (syncMode === 'cloud') await syncBooks();
      }
      if (typeof autostart === 'boolean') await setAutostart(autostart);
      return settingsView();
    }),
  );
  app.post(
    '/api/update',
    jsonOnly,
    wrap(async () => {
      const result = await updateLantern();
      await recordUpdate(result);
      hooks.onUpdated?.(result);
      return {
        ...result,
        restartNeeded:
          result.status === 'updated' && (result.needs.server || result.needs.desktop || result.depsPending),
        reloadNeeded: result.status === 'updated',
      };
    }),
  );
  app.post(
    '/api/restart',
    jsonOnly,
    wrap(async () => {
      if (typeof hooks.restart !== 'function')
        throw Object.assign(new Error('Relance automatique indisponible : fermer Lantern puis le relancer.'), {
          status: 409,
        });
      setTimeout(() => hooks.restart(), 300);
      return { restarting: true };
    }),
  );
  // Préférences de l'interface (réglages d'affichage, position de lecture…), gardées sur ce PC.
  app.get(
    '/api/prefs',
    wrap(() => readPrefs()),
  );
  app.put(
    '/api/prefs',
    jsonOnly,
    wrap((req) => updatePrefs(req.body)),
  );
  app.get(
    '/api/github',
    wrap(() => githubAccess()),
  );
  app.post(
    '/api/github/signin',
    jsonOnly,
    wrap(() => githubSignIn()),
  );
  app.post(
    '/api/github/signout',
    jsonOnly,
    wrap(() => githubSignOut()),
  );

  app.get(
    '/api/licenses',
    wrap(() => listLicenses()),
  );
  app.put(
    '/api/books/:slug/license',
    wrap((req) => saveLicense(req.params.slug, req.body || {})),
  );
  app.get(
    '/api/books/:slug',
    wrap((req) => getBook(req.params.slug)),
  );
  app.put(
    '/api/books/:slug/details',
    jsonOnly,
    wrap((req) => saveDetails(req.params.slug, req.body || {})),
  );
  app.post(
    '/api/books/:slug/chapters',
    jsonOnly,
    wrap((req) => addChapter(req.params.slug)),
  );
  app.put(
    '/api/books/:slug/chapters/:index/title',
    jsonOnly,
    wrap((req) => renameChapter(req.params.slug, Number(req.params.index), req.body || {})),
  );
  app.put(
    '/api/books/:slug/chapters/:index',
    wrap((req) => saveChapter(req.params.slug, Number(req.params.index), req.body)),
  );
  app.put(
    '/api/books/:slug/style',
    jsonOnly,
    wrap((req) => saveStyle(req.params.slug, req.body)),
  );
  app.post(
    '/api/books/:slug/style/image',
    express.raw({ type: 'image/*', limit: '30mb' }),
    wrap((req) =>
      saveDecorImage(req.params.slug, {
        buffer: req.body,
        contentType: req.headers['content-type'],
        filename: decodeURIComponent(req.headers['x-filename'] || 'decor'),
      }),
    ),
  );
  // Relecture : texte de référence (lignes modifiées depuis), et « Marquer comme relu ».
  app.get(
    '/api/books/:slug/reference',
    wrap((req) => referenceChapters(req.params.slug)),
  );
  app.post(
    '/api/books/:slug/reference',
    jsonOnly,
    wrap((req) => markReviewed(req.params.slug)),
  );
  app.get(
    '/api/books/:slug/bible',
    wrap((req) => getBible(req.params.slug)),
  );
  app.get(
    '/api/books/:slug/storyboard',
    wrap((req) => getStoryboard(req.params.slug)),
  );
  app.put(
    '/api/books/:slug/storyboard',
    wrap((req) => saveStoryboard(req.params.slug, req.body)),
  );
  app.post(
    '/api/books/:slug/shots/:shotId/images',
    express.raw({ type: 'image/*', limit: '50mb' }),
    wrap((req) =>
      addShotImage(req.params.slug, req.params.shotId, {
        buffer: req.body,
        contentType: req.headers['content-type'],
        filename: decodeURIComponent(req.headers['x-filename'] || 'image'),
      }),
    ),
  );

  // Suppression définitive d'une image d'un plan, fichier compris : { file: "<plan>/<fichier>" }.
  app.delete(
    '/api/books/:slug/shots/:shotId/images',
    jsonOnly,
    wrap((req) => deleteShotImage(req.params.slug, req.params.shotId, req.body?.file)),
  );

  // Images d'un livre : /media/<slug>/<plan>/<fichier>
  app.use('/media/:slug', (req, res, next) => {
    let dir;
    try {
      dir = imagesDir(req.params.slug);
    } catch (e) {
      return next(e);
    }
    express.static(dir, { fallthrough: true })(req, res, next);
  });
  // Images de décor d'un livre : /decor/<slug>/<fichier>
  app.use('/decor/:slug', (req, res, next) => {
    let dir;
    try {
      dir = path.join(bookDir(req.params.slug), 'decor');
    } catch (e) {
      return next(e);
    }
    express.static(dir, { fallthrough: false })(req, res, next);
  });

  // Interface construite par Vite.
  const dist = path.join(ROOT, 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api|\/media|\/decor).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (req, res) => res.type('text').send("L'interface n'est pas construite. Lance « npm start »."));
  }

  // Express reconnaît un gestionnaire d'erreurs à ses quatre paramètres : `next` doit rester.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({
      error: err.message || 'Erreur inconnue',
      code: typeof err.code === 'string' ? err.code : undefined,
      committed: err.committed,
    });
  });

  return app;
}

// Démarre le serveur sur 127.0.0.1 (accessible seulement depuis ton PC). Renvoie le port utilisé.
export async function startServer(port = 4317, hooks = {}) {
  await initDataLocation().catch(() => {});
  return new Promise((resolve, reject) => {
    const server = createApp(hooks).listen(port, '127.0.0.1', () => {
      const port = server.address().port;
      setServerPort(port);
      if (hooks.sync !== false) startSyncLoop();
      resolve({ server, port });
    });
    server.on('error', reject);
  });
}
