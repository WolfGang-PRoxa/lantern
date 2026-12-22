// Raccourcis de la fenêtre reconnus par le processus principal : fermer (Ctrl+W) et taille de l'interface (Ctrl + =,
// - et 0). Ctrl+, et F1 sont traités par la page (App.tsx), car ils marchent aussi dans le navigateur.

/**
 * Action d'un événement `before-input-event` d'Electron, ou null. Les touches sont lues d'après le caractère produit
 * (`key`) et non leur place, différente en AZERTY et en QWERTY ; le 0 d'un clavier AZERTY demande Maj, d'où `code`.
 */
function windowShortcutFor({ type, key, code, control, alt, meta }) {
  if (type !== 'keyDown' || !control || alt || meta) return null;
  if (key.toLowerCase() === 'w') return 'close';
  if (key === '=' || key === '+') return 'zoomIn';
  if (key === '-') return 'zoomOut';
  if (key === '0' || code === 'Digit0') return 'zoomReset';
  return null;
}

module.exports = { windowShortcutFor };
