// Langue de l'interface (standard « Langue de l'UI ») : anglais par défaut, français proposé.
// Mêmes dictionnaires que le serveur et l'application de bureau (src/locales) ; une clé absente du français
// s'affiche en anglais. La langue choisie est gardée par le serveur (settings.json, /api/language).
import { useSyncExternalStore } from 'react';
import en from '../locales/en.json';
import fr from '../locales/fr.json';

export type Language = 'en' | 'fr';
type Dictionary = Record<string, string>;
type Vars = Record<string, string | number>;

const dictionaries: Record<Language, Dictionary> = { en, fr };
export const LANGUAGES: { id: Language; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'fr', name: 'Français' },
];
const LOCALES: Record<Language, string> = { en: 'en-GB', fr: 'fr-FR' };

let current: Language = 'en';
const listeners = new Set<() => void>();

export const isLanguage = (value: unknown): value is Language => value === 'en' || value === 'fr';

export function language(): Language {
  return current;
}

/** Locale des dates et des nombres : en-GB (jour/mois) ou fr-FR. */
export function locale(): string {
  return LOCALES[current];
}

export function setLanguage(value: Language) {
  if (!isLanguage(value)) return;
  document.documentElement.lang = value;
  if (value === current) return;
  current = value;
  for (const listener of listeners) listener();
}

/** Langue préférée du navigateur ou du système : 'fr' si elle est française, sinon 'en'. */
export function browserLanguage(): Language {
  const first = (navigator.languages?.[0] || navigator.language || '').toLowerCase();
  return first.startsWith('fr') ? 'fr' : 'en';
}

/**
 * Texte de `key` dans la langue actuelle, {nom} remplacé par vars.nom. Avec vars.count, la forme du pluriel
 * `key.one` / `key.other` est choisie. Une clé inconnue est renvoyée telle quelle, pour se voir aux essais.
 */
export function t(key: string, vars?: Vars): string {
  const dict = dictionaries[current];
  let id = key;
  if (vars && typeof vars.count === 'number') {
    const form = new Intl.PluralRules(LOCALES[current]).select(vars.count);
    id = [`${key}.${form}`, `${key}.other`].find((k) => k in dict || k in dictionaries.en) || key;
  }
  const text = dict[id] ?? dictionaries.en[id] ?? id;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/** Rend le composant à nouveau quand la langue change. */
export function useLanguage(): Language {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

// ----- Formats -----

export const formatNumber = (n: number, options?: Intl.NumberFormatOptions) => n.toLocaleString(locale(), options);

export const formatDate = (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
  new Date(value).toLocaleString(locale(), options);

/** Taille d'un fichier : « 1,5 Go » ou « 1.5 GB ». */
export function formatSize(bytes: number): string {
  const units = ['units.bytes', 'units.kb', 'units.mb', 'units.gb'];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return t(units[i], { n: formatNumber(n, { maximumFractionDigits: i ? 1 : 0 }) });
}
