// Langue de l'interface (standard « Langue de l'UI ») : anglais par défaut, français proposé. Les textes sont dans
// src/locales/en.json (référence) et src/locales/fr.json ; une clé absente de fr.json s'affiche en anglais.
// Partagé par le processus principal d'Electron (main.cjs, updater.cjs, bridge.cjs), le serveur local (ESM) et le
// journal : tous chargent ce module CommonJS une seule fois et voient donc la même langue.
// Le choix est gardé dans settings.json (`language`, dossier des réglages, voir settingsDir dans settings.mjs). Tant
// qu'il n'est pas fait, la langue du système est utilisée (français si le système est en français, sinon anglais).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dictionaries = {
  en: require('../locales/en.json'),
  fr: require('../locales/fr.json'),
};
const LANGUAGES = Object.keys(dictionaries);
const LOCALES = { en: 'en-GB', fr: 'fr-FR' };

const isLanguage = (value) => LANGUAGES.includes(value);

function settingsDir() {
  if (process.env.LANTERN_SETTINGS_DIR) return process.env.LANTERN_SETTINGS_DIR;
  if (process.platform === 'win32')
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Lantern');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'lantern');
}

/** Lantern a-t-il déjà servi sur ce PC (réglages ou préférences présents) ? */
function existingInstall() {
  return ['settings.json', 'affichage.json'].some((file) => fs.existsSync(path.join(settingsDir(), file)));
}

/** Langue du système : 'fr' si la langue préférée du système est le français, sinon 'en'. */
function systemLanguage() {
  const tags = [];
  try {
    if (process.versions.electron) {
      const { app } = require('electron');
      if (app?.getPreferredSystemLanguages) tags.push(...app.getPreferredSystemLanguages());
      if (app?.getLocale) tags.push(app.getLocale());
    }
  } catch {
    // Electron pas prêt : les autres sources suffisent.
  }
  tags.push(process.env.LC_ALL, process.env.LC_MESSAGES, process.env.LANG);
  try {
    tags.push(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    // Pas de langue Intl.
  }
  const first = tags.find((tag) => tag && !/^(C|POSIX)(\.|$)/i.test(tag));
  return first && /^fr\b/i.test(first) ? 'fr' : 'en';
}

/**
 * Langue enregistrée dans settings.json, ou null tant qu'elle n'a pas été choisie. Un Lantern installé avant la 0.15
 * (settings.json sans clé `language`, ou affichage.json présent) garde le français sans rien demander ; une nouvelle
 * installation reçoit `language: null` au premier lancement (voir initInterface dans settings.mjs).
 */
function savedLanguage() {
  const dir = settingsDir();
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf-8'));
  } catch {
    data = null;
  }
  if (data && typeof data === 'object') {
    if (isLanguage(data.language)) return data.language;
    if ('language' in data) return null;
  }
  return existingInstall() ? 'fr' : null;
}

let current = null;
const listeners = new Set();

/** Langue actuelle de l'interface : celle choisie, sinon celle du système. */
function language() {
  if (!current) current = savedLanguage() || systemLanguage();
  return current;
}

/** Change la langue actuelle (une fois enregistrée dans settings.json) et prévient les abonnés. */
function setLanguage(value) {
  const next = isLanguage(value) ? value : savedLanguage() || systemLanguage();
  if (next === current) return;
  current = next;
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Un abonné ne doit pas empêcher les autres.
    }
  }
}

/** Appelle `listener(language)` après chaque changement ; renvoie la fonction qui l'arrête. */
function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const locale = (lang = language()) => LOCALES[lang] || LOCALES.en;

/**
 * Texte de `key` dans la langue actuelle, {nom} remplacé par vars.nom. Avec vars.count, la forme du pluriel
 * `key.one` / `key.other` est choisie. Une clé inconnue est renvoyée telle quelle, pour se voir aux essais.
 */
function t(key, vars, lang = language()) {
  const dict = dictionaries[lang] || dictionaries.en;
  let id = key;
  if (vars && typeof vars.count === 'number') {
    const form = new Intl.PluralRules(locale(lang)).select(vars.count);
    id = [`${key}.${form}`, `${key}.other`].find((k) => k in dict || k in dictionaries.en) || key;
  }
  const text = dict[id] ?? dictionaries.en[id] ?? id;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

module.exports = {
  settingsDir,
  existingInstall,
  t,
  language,
  setLanguage,
  onChange,
  locale,
  savedLanguage,
  systemLanguage,
  isLanguage,
  LANGUAGES,
  dictionaries,
};
