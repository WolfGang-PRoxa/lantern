// Thème de l'interface : 'system' (suit le mode clair ou sombre de Windows), 'light' ou 'dark'. Les thèmes du mode
// lecture sont à part (ReadingMode.tsx).
// Partagé par le processus principal d'Electron (main.cjs) et le serveur local (ESM), comme i18n.cjs.
// Le choix est gardé dans settings.json (`theme`).
const fs = require('node:fs');
const path = require('node:path');
const { settingsDir } = require('./i18n.cjs');

const THEMES = ['system', 'light', 'dark'];
/** Fond et texte des fenêtres avant l'affichage de l'interface (mêmes couleurs que styles.css). */
const WINDOW_COLORS = {
  light: { background: '#f6f1e6', text: '#22303a', muted: '#5b6872', accent: '#8a560a', danger: '#b0372e' },
  dark: { background: '#0b1116', text: '#dce6ec', muted: '#8ea2ae', accent: '#e8a948', danger: '#e57373' },
};

const isTheme = (value) => THEMES.includes(value);

/**
 * Thème enregistré dans settings.json. Un Lantern installé avant la 0.16 (settings.json sans clé `theme`, ou
 * affichage.json présent) garde l'interface sombre ; une nouvelle installation suit Windows.
 */
function savedTheme() {
  const dir = settingsDir();
  try {
    const { theme } = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf-8'));
    if (isTheme(theme)) return theme;
  } catch {
    // Pas de réglages lisibles : l'installation est reconnue à ses fichiers.
  }
  return ['settings.json', 'affichage.json'].some((file) => fs.existsSync(path.join(dir, file))) ? 'dark' : 'system';
}

const listeners = new Set();

/** Prévient les abonnés du thème choisi (une fois enregistré dans settings.json). */
function announceTheme(theme) {
  for (const listener of listeners) {
    try {
      listener(theme);
    } catch {
      // Un abonné ne doit pas empêcher les autres.
    }
  }
}

/** Appelle `listener(theme)` après chaque changement ; renvoie la fonction qui l'arrête. */
function onThemeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

module.exports = { THEMES, WINDOW_COLORS, isTheme, savedTheme, announceTheme, onThemeChange };
