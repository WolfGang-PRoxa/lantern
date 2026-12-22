import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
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
  recordState,
  getAutostart,
  setAutostart,
  UPDATE_INTERVALS,
  languageView,
  saveLanguage,
  initInterface,
  themeView,
  saveTheme,
  windowSettings,
  saveWindowSettings,
} from './settings.mjs';
import themes from './theme.cjs';
import { compareVersions, whatsNewSince } from './changelog.mjs';
import { supportView, setSupportHidden, setOwnerCheck, isOwnerAccount } from './support.mjs';
import { readPrefs, updatePrefs } from './prefs.mjs';
import {
  syncBooks,
  syncView,
  syncIdle,
  startSyncLoop,
  initDataLocation,
  beginOwnWrite,
  setServerPort,
  startSignIn,
  startLink,
  completeSignIn,
  accountView,
  removeIdentity,
  dismissNotice,
  PROVIDER_NAMES,
  signOut,
  removeDevice,
  trashView,
  restoreFromTrash,
} from './sync.mjs';
import { dataGeneration } from './paths.mjs';
import { changeDataFolder, dataIdle, locationView, openDataFolder, openWithSystem } from './datafolder.mjs';
import journal from './journal.cjs';
import i18n from './i18n.cjs';

const { t } = i18n;

// Signalement d'un problème : nouvelle issue sur le dépôt de Lantern (public).
const ISSUE_URL = 'https://github.com/WolfGang-PRoxa/lantern/issues/new';

// Version de Lantern (package.json de l'installation).
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')).version;

// Nouveautés à afficher : versions installées depuis la dernière dont les nouveautés ont été vues.
async function whatsNew(settings) {
  if (!settings.showWhatsNew || !settings.seenVersion || compareVersions(settings.seenVersion, VERSION) >= 0)
    return null;
  const notes = await whatsNewSince(settings.seenVersion, VERSION, i18n.language());
  return notes ? { version: VERSION, from: settings.seenVersion, notes } : null;
}

// Au lancement : première installation, ou nouveautés désactivées, rien à afficher ; Lantern 0.11 ou avant (une
// recherche de mise à jour déjà enregistrée), les nouveautés de la 0.12 s'affichent.
async function initSeenVersion() {
  const settings = await readSettings();
  if (!settings.seenVersion)
    await recordState({ seenVersion: settings.lastCheck && settings.showWhatsNew ? '0.11.0' : VERSION });
  else if (!settings.showWhatsNew && settings.seenVersion !== VERSION) await recordState({ seenVersion: VERSION });
}

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res))
    .then((data) => res.json(data))
    .catch(next);

// hooks.mode : 'desktop' (fenêtre Electron) ou 'browser'.
// hooks.updater : mises à jour de l'application installée (src/desktop/updater.cjs) ; absent en version navigateur.
// hooks.openInBrowser() : ouvre l'interface dans le navigateur (application de bureau).
// hooks.windowState() : { displays, current, min }, les écrans et la fenêtre actuelle ; hooks.windowSaved(settings) :
// réglages de la fenêtre changés (application de bureau).
// hooks.createShortcut(place) : crée le raccourci « Lantern », renvoie 'created', 'taken' ou 'failed' (installée, Windows).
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
  if (!LOCAL_HOSTS.has(hostnameOf(req.headers.host || '')))
    return res.status(403).type('text').send(t('server.accessDenied'));
  const origin = req.headers.origin;
  if (!SAFE_METHODS.has(req.method) && origin !== undefined && !LOCAL_HOSTS.has(hostnameOf(origin)))
    return res.status(403).json({ error: t('server.foreignRequest') });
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
        error: t('server.dataChanged'),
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
    req.is('application/json') ? next() : res.status(415).json({ error: t('server.jsonExpected') });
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
  app.delete(
    '/api/sync/notice',
    wrap(() => dismissNotice()),
  );

  // Compte de synchronisation (service de Lantern, connexion avec GitHub ou Google dans le navigateur).
  app.get(
    '/api/compte',
    wrap(() => accountView()),
  );
  app.post(
    '/api/compte/connexion',
    jsonOnly,
    wrap((req) => startSignIn({ provider: req.body?.provider, choose: req.body?.choose === true })),
  );
  // « Ajouter un compte Google/GitHub » au compte de ce PC.
  app.post(
    '/api/compte/lien',
    jsonOnly,
    wrap((req) => startLink({ provider: req.body?.provider })),
  );
  app.delete(
    '/api/compte/identites/:id',
    wrap((req) => removeIdentity(req.params.id)),
  );
  // Retour du navigateur après l'autorisation sur GitHub ou Google (redirigé par le service vers ce serveur local).
  app.get('/api/compte/retour', async (req, res) => {
    const saved = themes.savedTheme();
    const { light, dark } = themes.WINDOW_COLORS;
    const color = (name) => `light-dark(${light[name]},${dark[name]})`;
    const pageFor = (title, text, ok) =>
      `<!doctype html><html lang="${i18n.language()}"><meta charset="utf-8"><title>Lantern</title><style>:root{color-scheme:${saved === 'system' ? 'light dark' : saved}}body{margin:0;min-height:100vh;display:grid;place-items:center;background:${color('background')};color:${color('text')};font:16px system-ui,'Segoe UI',sans-serif}main{max-width:32rem;padding:24px}h1{color:${color(ok ? 'accent' : 'danger')};font-size:1.3rem}</style><main><h1>${title}</h1><p>${text}</p></main></html>`;
    const escape = (t) =>
      String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    try {
      const { compte, linked } = await completeSignIn(req.query.code, req.query.nonce);
      const vars = {
        provider: PROVIDER_NAMES[compte.fournisseur] || 'GitHub',
        name: escape(compte.nom || compte.login),
      };
      res
        .type('html')
        .send(
          linked
            ? pageFor(t('signin.page.linked.title'), t('signin.page.linked.text', vars), true)
            : pageFor(t('signin.page.connected.title'), t('signin.page.connected.text', vars), true),
        );
    } catch (err) {
      res
        .status(err.status || 400)
        .type('html')
        .send(
          pageFor(t('signin.page.failed.title'), t('signin.page.failed.text', { error: escape(err.message) }), false),
        );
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
  // Choix du dossier des données avec la fenêtre de Windows (application de bureau seulement).
  app.post(
    '/api/folder/pick',
    jsonOnly,
    wrap(async () => {
      if (typeof hooks.pickFolder !== 'function')
        throw Object.assign(new Error(t('server.folderPath')), { status: 409 });
      return { folder: (await hooks.pickFolder('data')) || null };
    }),
  );
  // Paramètres de ce PC : mises à jour, synchronisation, démarrage avec Windows.
  const updater = hooks.updater || null;
  const settingsView = async () => {
    const [settings, autostart] = await Promise.all([readSettings(), getAutostart()]);
    return {
      autoUpdate: settings.autoUpdate,
      updateInterval: settings.updateInterval,
      autoDownload: settings.autoDownload,
      installOnQuit: settings.installOnQuit,
      showWhatsNew: settings.showWhatsNew,
      updates: updater
        ? updater.status()
        : { state: 'unavailable', available: false, message: t('server.updatesDesktopOnly') },
      lastCheck: settings.lastCheck || null,
      whatsNew: await whatsNew(settings),
      // Dossier des données (copie des livres), hors du dossier de l'installation.
      dataFolder: locationView(),
      canPickFolder: typeof hooks.pickFolder === 'function',
      sync: syncView(),
      autostart,
      version: VERSION,
      mode,
      logFile: journal.logFile(),
      canOpenInBrowser: typeof hooks.openInBrowser === 'function',
    };
  };
  app.get('/api/settings', wrap(settingsView));
  // Langue de l'interface : { language, chosen } ; PUT { language } l'enregistre (menus de l'icône compris).
  app.get(
    '/api/language',
    wrap(() => languageView()),
  );
  app.put(
    '/api/language',
    jsonOnly,
    wrap((req) => saveLanguage(req.body?.language)),
  );
  // Thème de l'interface : { theme } ; PUT { theme } l'enregistre (fenêtre et barre de titre comprises).
  app.get('/api/theme', wrap(themeView));
  app.put(
    '/api/theme',
    jsonOnly,
    wrap((req) => saveTheme(req.body?.theme)),
  );
  // Fenêtre de l'application : { mode, bounds, closeToTray, displays, current, min } ; null dans la version navigateur.
  const windowView = async (saved) =>
    typeof hooks.windowState === 'function'
      ? {
          ...(saved || (await windowSettings())),
          ...hooks.windowState(),
          canCreateShortcuts: typeof hooks.createShortcut === 'function',
        }
      : null;
  app.get(
    '/api/window',
    wrap(() => windowView()),
  );
  app.put(
    '/api/window',
    jsonOnly,
    wrap(async (req) => {
      const saved = await saveWindowSettings(req.body);
      hooks.windowSaved?.(saved);
      return windowView(saved);
    }),
  );
  app.post(
    '/api/shortcut',
    jsonOnly,
    wrap(async (req) => {
      const { place } = req.body;
      const available = typeof hooks.createShortcut === 'function' && ['desktop', 'startMenu'].includes(place);
      const result = available ? hooks.createShortcut(place) : 'failed';
      if (result !== 'created')
        throw Object.assign(new Error(t(`server.shortcut.${result}`)), { status: result === 'taken' ? 409 : 400 });
      return { ok: true };
    }),
  );
  app.put(
    '/api/settings',
    jsonOnly,
    wrap(async (req) => {
      const body = req.body || {};
      const { autostart } = body;
      const updates = {};
      for (const key of ['autoUpdate', 'autoDownload', 'installOnQuit', 'showWhatsNew'])
        if (typeof body[key] === 'boolean') updates[key] = body[key];
      if (UPDATE_INTERVALS.includes(body.updateInterval)) updates.updateInterval = body.updateInterval;
      if (Object.keys(updates).length) {
        const saved = await writeSettingsPatch(updates);
        updater?.configure(saved);
        if (updates.showWhatsNew === false) await recordState({ seenVersion: VERSION });
      }
      if (typeof autostart === 'boolean') await setAutostart(autostart);
      return settingsView();
    }),
  );
  // Mises à jour (application installée) : rechercher, télécharger, redémarrer pour installer.
  const needUpdater = () => {
    if (!updater) throw Object.assign(new Error(t('server.updatesDesktopOnly')), { status: 409 });
    return updater;
  };
  app.post(
    '/api/update/check',
    jsonOnly,
    wrap(async () => {
      await needUpdater().check();
      return settingsView();
    }),
  );
  app.post(
    '/api/update/download',
    jsonOnly,
    wrap(async () => {
      await needUpdater().download();
      return settingsView();
    }),
  );
  app.post(
    '/api/update/install',
    jsonOnly,
    wrap(async () => {
      if (!(await needUpdater().install()))
        throw Object.assign(new Error(t('server.updateNotDownloaded')), { status: 409 });
      return { installing: true };
    }),
  );
  // Bouton « Buy Me a Coffee » : affiché pour tous, masquable par le propriétaire seulement (voir support.mjs).
  // Le compte est redemandé au service au plus une fois par minute.
  let owner = { at: 0, value: false };
  setOwnerCheck(async () => {
    if (Date.now() - owner.at < 60_000) return owner.value;
    owner = { at: Date.now(), value: isOwnerAccount(await accountView()) };
    return owner.value;
  });
  app.get('/api/support', wrap(supportView));
  app.put(
    '/api/support',
    jsonOnly,
    wrap((req) => setSupportHidden(req.body?.hidden === true)),
  );
  // Nouveautés vues (fenêtre affichée après une mise à jour).
  app.post(
    '/api/whats-new/seen',
    jsonOnly,
    wrap(async () => {
      await recordState({ seenVersion: VERSION });
      return { seen: VERSION };
    }),
  );
  // Journal d'erreurs : erreurs de la fenêtre (au plus 30 par minute), ouverture du journal, signalement d'un problème.
  let windowLog = { at: 0, count: 0 };
  app.post(
    '/api/log',
    jsonOnly,
    wrap((req) => {
      const body = req.body || {};
      if (Date.now() - windowLog.at > 60_000) windowLog = { at: Date.now(), count: 0 };
      if (++windowLog.count > 30) return { logged: false };
      const level = body.level === 'avertissement' ? 'warn' : 'error';
      const text = (value) => (typeof value === 'string' ? value.slice(0, 8000) : '');
      journal[level](t('log.window', { message: text(body.message) || t('log.noMessage') }), text(body.detail));
      return { logged: true };
    }),
  );
  app.post(
    '/api/log/open',
    jsonOnly,
    wrap(async () => {
      const file = journal.logFile();
      if (!fs.existsSync(file)) journal.info(t('log.opened'));
      const target = fs.existsSync(file) ? file : journal.logsDir();
      if (typeof hooks.openFolder === 'function') await hooks.openFolder(target);
      else await openWithSystem(target);
      return { file };
    }),
  );
  app.get(
    '/api/report',
    wrap(() => ({ text: journal.report({ mode }), issueUrl: ISSUE_URL, logFile: journal.logFile() })),
  );
  // Application de bureau : l'interface s'ouvre aussi dans le navigateur habituel.
  app.post(
    '/api/open-in-browser',
    jsonOnly,
    wrap(async () => {
      if (typeof hooks.openInBrowser !== 'function')
        throw Object.assign(new Error(t('server.alreadyInBrowser')), { status: 409 });
      await hooks.openInBrowser();
      return { opened: true };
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
    app.get('/', (req, res) => res.type('text').send(t('server.notBuilt')));
  }

  // Express reconnaît un gestionnaire d'erreurs à ses quatre paramètres : `next` doit rester.
  // Les erreurs prévues (avec un statut) ont déjà un message pour l'utilisateur ; les autres reçoivent un message
  // compréhensible, et leur détail technique (sans secret) est noté dans le journal et renvoyé dans `details`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || (err.code === 'ENOENT' ? 404 : 500);
    const where = `${req.method} ${req.path}`;
    const technical = !err.status && !err.statusCode;
    if (status >= 500) journal.error(`${where} :`, err);
    res.status(status).json({
      error: technical ? friendlyMessage(err) : err.message || t('server.unknownError'),
      code: typeof err.code === 'string' ? err.code : undefined,
      committed: err.committed,
      details:
        technical || status >= 500
          ? journal.redact(`${where} : ${err.code ? `${err.code} ` : ''}${err.message}`)
          : undefined,
    });
  });

  return app;
}

// Message pour l'utilisateur d'une erreur non prévue (fichier, disque…) : ce qui s'est passé et quoi faire.
// Clés des messages dans les dictionnaires (friendly.<code>).
const FRIENDLY = {
  ENOENT: 'ENOENT',
  ENOSPC: 'ENOSPC',
  EACCES: 'EACCES',
  EPERM: 'EACCES',
  EBUSY: 'EBUSY',
  ENOTEMPTY: 'EBUSY',
  EMFILE: 'EMFILE',
};
export function friendlyMessage(err) {
  if (err?.type === 'entity.too.large') return t('friendly.tooLarge');
  if (err?.type === 'entity.parse.failed') return t('friendly.parse');
  return FRIENDLY[err?.code] ? t(`friendly.${FRIENDLY[err.code]}`) : t('friendly.unexpected');
}

// Démarre le serveur sur 127.0.0.1 (accessible seulement depuis ton PC). Renvoie le port utilisé.
export async function startServer(port = 4317, hooks = {}) {
  await initInterface().catch((err) => journal.warn(t('log.interfaceNotRead'), err));
  journal.info(
    t('log.starting', {
      version: VERSION,
      mode: t(hooks.mode === 'desktop' ? 'log.mode.desktop' : 'log.mode.browser'),
      system: `${os.type()} ${os.release()}, Node ${process.versions.node}${process.versions.electron ? `, Electron ${process.versions.electron}` : ''}`,
    }),
  );
  await initDataLocation().catch(() => {});
  await initSeenVersion().catch(() => {});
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
