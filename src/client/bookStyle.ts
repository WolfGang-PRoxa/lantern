import type { CSSProperties } from 'react';
import { decorUrl } from './api';
import type { BookStyle } from './types';

// Style visuel d'un livre, appliqué au mode lecture : il remplace, réglage par réglage, les couleurs du
// thème de lecture et ajoute un décor autour des pages. Seule la présentation change, jamais le texte.

export type ColorKey = 'background' | 'page' | 'text' | 'titles' | 'accent' | 'marks';

export const COLOR_FIELDS: { key: ColorKey; label: string; hint: string; cssVar: string }[] = [
  { key: 'background', label: 'Fond', hint: 'Autour des pages', cssVar: '--rm-bg' },
  { key: 'page', label: 'Page', hint: 'Le papier', cssVar: '--rm-page' },
  { key: 'text', label: 'Texte', hint: 'Couleur du texte', cssVar: '--rm-text' },
  { key: 'titles', label: 'Titres', hint: 'Livre et chapitres', cssVar: '--rm-title' },
  { key: 'accent', label: 'Accent', hint: 'Lettrines, ornements', cssVar: '--rm-accent' },
  { key: 'marks', label: 'Repères', hint: 'Titres courants, numéros de page', cssVar: '--rm-muted' },
];

export const DECORS: { id: NonNullable<BookStyle['decor']>; label: string }[] = [
  { id: 'aucun', label: 'Uni' },
  { id: 'vignette', label: 'Vignette' },
  { id: 'brume', label: 'Brume' },
  { id: 'grain', label: 'Grain' },
  { id: 'rayures', label: 'Rayures' },
  { id: 'image', label: 'Image' },
];

export const FRAMES: { id: NonNullable<BookStyle['frame']>; label: string }[] = [
  { id: 'aucun', label: 'Aucun' },
  { id: 'filet', label: 'Filet' },
  { id: 'double', label: 'Double' },
  { id: 'coins', label: 'Coins' },
];

export const TITLE_FONTS: { id: NonNullable<BookStyle['titleFont']>; label: string; family?: string }[] = [
  { id: 'texte', label: 'Texte' },
  { id: 'classique', label: 'Classique', family: "Georgia, Cambria, 'Times New Roman', serif" },
  { id: 'capitales', label: 'CAPITALES' },
  { id: 'moderne', label: 'Moderne', family: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
];

export const ORNAMENTS: NonNullable<BookStyle['ornament']>[] = ['❦', '❧', '✦', '⁂', '◆', '☾', 'aucun'];

// Ambiances prêtes à l'emploi : un point de départ, chaque réglage reste modifiable ensuite.
export const PRESETS: { id: string; label: string; style: BookStyle }[] = [
  {
    id: 'lune',
    label: 'Nuit de lune',
    style: {
      background: '#0a0f17',
      page: '#121a26',
      text: '#cfd6e0',
      titles: '#e9edf3',
      accent: '#9fb7d9',
      marks: '#6b7a90',
      decor: 'brume',
      frame: 'filet',
      titleFont: 'capitales',
      ornament: '☾',
      dropCap: true,
    },
  },
  {
    id: 'parchemin',
    label: 'Parchemin',
    style: {
      background: '#3b2a1a',
      page: '#efe2c4',
      text: '#3a2a18',
      titles: '#5a3410',
      accent: '#8a4b12',
      marks: '#8a7354',
      decor: 'vignette',
      frame: 'double',
      titleFont: 'classique',
      ornament: '❦',
      dropCap: true,
    },
  },
  {
    id: 'foret',
    label: 'Forêt',
    style: {
      background: '#0f1a14',
      page: '#f1efe6',
      text: '#23251f',
      titles: '#2f4a36',
      accent: '#5d7f3e',
      marks: '#7b806f',
      decor: 'grain',
      frame: 'coins',
      titleFont: 'texte',
      ornament: '❧',
      dropCap: true,
    },
  },
  {
    id: 'braises',
    label: 'Braises',
    style: {
      background: '#140b08',
      page: '#1b1411',
      text: '#e5d6c8',
      titles: '#f2c48d',
      accent: '#e07a3a',
      marks: '#8c7462',
      decor: 'brume',
      frame: 'aucun',
      titleFont: 'capitales',
      ornament: '✦',
      dropCap: true,
    },
  },
];

export const isEmptyStyle = (s: BookStyle) => Object.keys(s).length === 0;

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Variables CSS et attributs à poser sur la racine du mode lecture.
export function bookStyleProps(
  style: BookStyle,
  slug: string,
): { vars: CSSProperties; attrs: Record<string, string | undefined> } {
  const vars: Record<string, string> = {};
  for (const f of COLOR_FIELDS) {
    const value = style[f.key];
    if (value) vars[f.cssVar] = value;
  }
  if (style.page) {
    vars['--rm-bar'] = `color-mix(in srgb, ${style.page} 92%, transparent)`;
    vars.colorScheme = luminance(style.page) < 0.25 ? 'dark' : 'light';
  }
  if (style.page || style.marks) vars['--rm-line'] = 'color-mix(in srgb, var(--rm-muted) 32%, var(--rm-page))';
  // Barres du haut et du bas : posées sur le fond, elles prennent une couleur lisible sur ce fond.
  if (style.background) {
    const chrome = luminance(style.background) < 0.18 ? '#ece6da' : '#2a241c';
    vars['--rm-chrome'] = chrome;
    vars['--rm-chrome-muted'] = `color-mix(in srgb, ${chrome} 62%, ${style.background})`;
    vars['--rm-chrome-line'] = `color-mix(in srgb, ${chrome} 22%, ${style.background})`;
  }
  const font = TITLE_FONTS.find((f) => f.id === style.titleFont)?.family;
  if (font) vars['--rm-title-font'] = font;
  if (style.decor === 'image' && style.image) {
    vars['--rm-decor-image'] = `url("${decorUrl(slug, style.image)}")`;
    vars['--rm-decor-dim'] = String((style.imageDim ?? 35) / 100);
  }
  return {
    vars: vars as CSSProperties,
    attrs: {
      'data-decor':
        style.decor && style.decor !== 'aucun' && (style.decor !== 'image' || style.image) ? style.decor : undefined,
      'data-frame': style.frame && style.frame !== 'aucun' ? style.frame : undefined,
      'data-titles': style.titleFont === 'capitales' ? 'capitales' : undefined,
      'data-dropcap': style.dropCap === false ? 'off' : undefined,
      'data-blur': style.decor === 'image' && style.imageBlur ? 'on' : undefined,
    },
  };
}
