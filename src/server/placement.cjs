// Fenêtre à l'ouverture (Paramètres › Fenêtre) : agrandie sur l'écran principal, ou à la taille et à la position
// choisies. Même réglage que CV Studio, Modding Manager et ULA. Calculs seulement (aucune dépendance à Electron),
// partagés par le serveur local (settings.json, `window`) et le processus principal d'Electron.

const MIN_SIZE = { width: 640, height: 480 };
const MODES = ['maximized', 'custom'];

/** Rectangle en pixels entiers, au moins de la taille minimale ; null si une valeur manque ou n'est pas un nombre. */
function normalizeBounds(value) {
  if (!value || typeof value !== 'object') return null;
  const bounds = {};
  for (const key of ['x', 'y', 'width', 'height']) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key])) return null;
    bounds[key] = Math.round(value[key]);
  }
  bounds.width = Math.max(MIN_SIZE.width, bounds.width);
  bounds.height = Math.max(MIN_SIZE.height, bounds.height);
  return bounds;
}

/** Réglage complet à partir de ce qui est enregistré : { mode, bounds } (bounds : null tant que rien n'est choisi). */
function normalizePlacement(value) {
  return {
    mode: MODES.includes(value?.mode) ? value.mode : 'maximized',
    bounds: normalizeBounds(value?.bounds),
  };
}

const overlap = (a, b) => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
};

/**
 * Emplacement personnalisé, ou null si la fenêtre doit s'ouvrir agrandie : mode « Grande fenêtre », ou moins de 30 %
 * de la fenêtre visible sur les écrans présents (écran débranché).
 */
function customBounds(placement, workAreas) {
  const { mode, bounds } = normalizePlacement(placement);
  if (mode !== 'custom' || !bounds) return null;
  const visible = workAreas.reduce((sum, area) => sum + overlap(bounds, area), 0);
  return visible >= bounds.width * bounds.height * 0.3 ? bounds : null;
}

/** Fenêtre centrée sur l'écran principal : sa taille quand elle n'est plus agrandie. */
function centeredBounds(workArea) {
  const width = Math.min(1440, workArea.width);
  const height = Math.min(900, workArea.height);
  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
    width,
    height,
  };
}

module.exports = { MIN_SIZE, MODES, normalizeBounds, normalizePlacement, customBounds, centeredBounds };
