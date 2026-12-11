// Journal d'erreurs de Lantern (standard « Erreurs et logs ») : %APPDATA%\Lantern\logs\lantern.log sous Windows,
// ~/.config/lantern/logs/lantern.log ailleurs (dossier des réglages, voir settingsDir dans settings.mjs).
// Une ligne par entrée : date et heure locales, niveau (ERROR, WARNING, INFO en anglais ; ERREUR, AVERTISSEMENT, INFO en
// français), version de Lantern, message. Le journal est écrit dans la langue de l'interface (i18n.cjs).
// Environ 1 Mo par fichier, trois fichiers en rotation (lantern.log, lantern.1.log, lantern.2.log). journal.json, dans
// le dossier des réglages, garde les 100 dernières entrées. Rien de secret n'y entre : clés, jetons, codes, en-têtes
// d'autorisation, adresses e-mail et nom du compte Windows dans les chemins sont masqués avant l'écriture.
// Module CommonJS : chargé dès le début du processus principal d'Electron (main.cjs), et par le serveur (ESM).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const i18n = require('./i18n.cjs');

const MAX_SIZE = 1024 * 1024;
const FILES = 3;
const JSON_ENTRIES = 100;
const JSON_MESSAGE = 2000;
const MAX_LINE = 16 * 1024;
// Niveaux : clés log.level.<niveau> des dictionnaires.
const LEVELS = { erreur: 'log.level.error', avertissement: 'log.level.warning', info: 'log.level.info' };

let version = null;
function appVersion() {
  if (version) return version;
  try {
    version = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf-8')).version;
  } catch {
    version = '?';
  }
  return version;
}

function settingsDir() {
  if (process.env.LANTERN_SETTINGS_DIR) return process.env.LANTERN_SETTINGS_DIR;
  if (process.platform === 'win32')
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Lantern');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'lantern');
}
const logsDir = () => path.join(settingsDir(), 'logs');
const logFile = (n = 0) => path.join(logsDir(), n ? `lantern.${n}.log` : 'lantern.log');
const jsonFile = () => path.join(settingsDir(), 'journal.json');

// ----- Masquage -----

const HIDDEN = '[masqué]';
const SECRET_NAMES =
  'access_token|refresh_token|id_token|client_secret|authorization|password|mot_de_passe|secret|token|jeton|chiffre|nonce|cle|clé|key';
const PATTERNS = [
  // En-têtes « Authorization: Bearer … » / « Basic … ».
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  // « jeton: … », "token":"…", secret=…
  [new RegExp(`(["']?\\b(?:${SECRET_NAMES})["']?\\s*[:=]\\s*["']?)[^"'\\s&,;)}\\]]+`, 'gi'), `$1${HIDDEN}`],
  // Paramètres d'adresse : ?code=…&state=…
  [/([?&#](?:code|state|nonce|jeton|token|key)=)[^&#\s"']+/gi, `$1${HIDDEN}`],
  // Secrets de client Google, jetons GitHub et Google.
  [/\bGOCSPX-[A-Za-z0-9_-]+/g, HIDDEN],
  [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, HIDDEN],
  [/\bgithub_pat_[A-Za-z0-9_]{16,}/g, HIDDEN],
  [/\bya29\.[A-Za-z0-9._-]+/g, HIDDEN],
  // JWT (id_token).
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, HIDDEN],
  // Longues suites aléatoires (clés de PC, empreintes) : au moins 32 caractères sans espace ni séparateur de chemin.
  [/(?<![A-Za-z0-9_./\\-])[A-Za-z0-9_+=-]{32,}(?![A-Za-z0-9_./\\-])/g, HIDDEN],
  // Adresses e-mail.
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, '[e-mail]'],
  // Nom du compte Windows ou Linux dans les chemins.
  [/([\\/](?:Users|home)[\\/])[^\\/\s"':]+/gi, '$1[utilisateur]'],
];

/** Texte sans secret : à utiliser pour tout ce qui part dans le journal ou dans un signalement. */
function redact(text) {
  let out = String(text ?? '');
  for (const [re, by] of PATTERNS) out = out.replace(re, by);
  // Marques dans la langue du journal.
  return out.replaceAll(HIDDEN, i18n.t('log.hidden')).replaceAll('[utilisateur]', i18n.t('log.user'));
}

// ----- Écriture -----

function describe(value) {
  if (value === undefined || value === null || value === '') return '';
  if (value instanceof Error) {
    let text = value.stack || `${value.name}: ${value.message}`;
    if (value.code && !text.includes(String(value.code))) text += ` (${value.code})`;
    if (value.cause) text += `\n${i18n.t('log.cause', { cause: describe(value.cause) })}`;
    return text;
  }
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const two = (n) => String(n).padStart(2, '0');
function stamp(d) {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

function rotate(incoming) {
  let size;
  try {
    size = fs.statSync(logFile()).size;
  } catch {
    return;
  }
  if (size + incoming <= MAX_SIZE) return;
  fs.rmSync(logFile(FILES - 1), { force: true });
  for (let n = FILES - 2; n >= 0; n--) {
    try {
      fs.renameSync(logFile(n), logFile(n + 1));
    } catch {
      // Fichier absent : rien à décaler.
    }
  }
}

let recent = null;
function remember(entry) {
  if (!recent) {
    try {
      const saved = JSON.parse(fs.readFileSync(jsonFile(), 'utf-8'));
      recent = Array.isArray(saved.entries) ? saved.entries : [];
    } catch {
      recent = [];
    }
  }
  recent.push(entry);
  if (recent.length > JSON_ENTRIES) recent = recent.slice(-JSON_ENTRIES);
  const tmp = `${jsonFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ app: 'Lantern', entries: recent }, null, 1));
  fs.renameSync(tmp, jsonFile());
}

// Essais (node --test) : sans dossier de réglages dédié, rien n'est écrit dans le vrai journal ni dans la console.
const underTest = () => Boolean(process.env.NODE_TEST_CONTEXT);
let echo = !underTest();
let last = { key: '', at: 0 };

/**
 * Ajoute une entrée au journal. `detail` : une erreur (sa pile est gardée), un objet ou un texte.
 * La même entrée répétée dans les cinq secondes n'est écrite qu'une fois. Ne lève jamais d'erreur.
 */
function write(level, message, detail) {
  if (underTest() && !process.env.LANTERN_SETTINGS_DIR) return;
  try {
    const now = new Date();
    const more = describe(detail);
    let text = redact(more ? `${message} ${more}` : String(message)).replace(/\r/g, '');
    if (text.length > MAX_LINE) text = `${text.slice(0, MAX_LINE)}… ${i18n.t('log.cut')}`;
    const key = `${level}|${text}`;
    if (key === last.key && now - last.at < 5000) return;
    last = { key, at: now.getTime() };
    const line = `${stamp(now)} [${i18n.t(LEVELS[level])}] ${appVersion()} ${text.replace(/\n/g, '\n    ')}\n`;
    if (echo) (level === 'info' ? console.log : console.error)(line.trimEnd());
    fs.mkdirSync(logsDir(), { recursive: true });
    rotate(Buffer.byteLength(line));
    fs.appendFileSync(logFile(), line, 'utf-8');
    remember({ at: now.toISOString(), niveau: level, version: appVersion(), message: text.slice(0, JSON_MESSAGE) });
  } catch {
    // Le journal ne doit jamais faire tomber Lantern (disque plein, dossier en lecture seule…).
  }
}

const error = (message, detail) => write('erreur', message, detail);
const warn = (message, detail) => write('avertissement', message, detail);
const info = (message, detail) => write('info', message, detail);

/** Les `count` dernières lignes du journal (fichier courant et précédent), déjà masquées. */
function tail(count = 200) {
  const lines = [];
  for (const n of [1, 0]) {
    try {
      lines.push(...fs.readFileSync(logFile(n), 'utf-8').split('\n').filter(Boolean));
    } catch {
      // Fichier absent.
    }
  }
  return lines.slice(-count).map(redact);
}

/** Texte prêt à coller dans un signalement : version, système, dernières lignes du journal. */
function report({ mode } = {}) {
  const v = process.versions;
  const system = `${os.type()} ${os.release()} (${os.arch()})`;
  const lines = tail(200);
  const t = i18n.t;
  return [
    `Lantern ${appVersion()}${mode ? ` (${t(mode === 'desktop' ? 'log.mode.desktop' : 'log.mode.browser')})` : ''}`,
    t('log.report.system', { system }),
    v.electron ? `Electron ${v.electron}, Node ${v.node}` : `Node ${v.node}`,
    '',
    t('log.report.lines', { count: lines.length }),
    '```',
    ...(lines.length ? lines : [t('log.report.empty')]),
    '```',
  ].join('\n');
}

/** Erreurs non prévues du processus : écrites dans le journal. `onFatal` décide de la suite (quitter, prévenir…). */
function captureProcess(proc = process, { onFatal } = {}) {
  proc.on('uncaughtException', (err) => {
    error(i18n.t('log.uncaught'), err);
    if (onFatal) onFatal(err);
  });
  proc.on('unhandledRejection', (reason) => warn(i18n.t('log.unhandledRejection', { error: '' }).trim(), reason));
}

module.exports = {
  error,
  warn,
  info,
  redact,
  tail,
  report,
  captureProcess,
  logsDir,
  logFile,
  jsonFile,
  appVersion,
  MAX_SIZE,
  FILES,
  JSON_ENTRIES,
  // Essais : pas de copie dans la console.
  setEcho: (on) => {
    echo = Boolean(on);
  },
  resetForTests: () => {
    recent = null;
    last = { key: '', at: 0 };
  },
};
