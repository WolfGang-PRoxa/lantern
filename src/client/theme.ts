// Thème de l'interface : suivre Windows, clair ou sombre. Le choix est gardé par le serveur (settings.json,
// /api/theme) ; styles.css lit le résultat dans <html data-theme="light|dark">. Le premier affichage est réglé par
// public/theme.js, avant la feuille de style. Dans l'application de bureau, prefers-color-scheme suit déjà le choix
// (nativeTheme.themeSource) ; dans le navigateur, il donne le mode du système.
import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'settings.general.theme.system' },
  { id: 'light', label: 'settings.general.theme.light' },
  { id: 'dark', label: 'settings.general.theme.dark' },
];

const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
let current: Theme = 'system';
const listeners = new Set<() => void>();

function apply() {
  const light = current === 'system' ? lightQuery.matches : current === 'light';
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
}

export function setTheme(value: Theme) {
  current = value;
  apply();
  for (const listener of listeners) listener();
}

/**
 * Suit les changements de mode de Windows. Le choix est relu à chaque changement : il a pu être modifié depuis une
 * autre fenêtre (Lantern ouvert à la fois dans l'application et dans le navigateur).
 */
export function followSystemTheme(readTheme: () => Promise<Theme>) {
  lightQuery.addEventListener('change', () => {
    apply();
    readTheme()
      .then(setTheme)
      .catch(() => {});
  });
}

/** Thème choisi ; rend le composant à nouveau quand il change. */
export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
