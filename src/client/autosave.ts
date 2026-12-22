// Enregistrements automatiques en attente (texte des chapitres), terminés d'un coup quand il le faut (en quittant
// l'onglet ou Lantern par exemple), pour que rien de ce qui vient d'être tapé ne manque.

const flushers = new Set<() => Promise<unknown>>();

export function registerFlush(flush: () => Promise<unknown>) {
  flushers.add(flush);
  return () => {
    flushers.delete(flush);
  };
}

export async function flushAll() {
  await Promise.allSettled([...flushers].map((f) => f()));
}

// Appelé par l'application de bureau juste avant de quitter (savePendingText, src/desktop/main.cjs).
declare global {
  interface Window {
    lanternFlush?: () => Promise<void>;
  }
}
window.lanternFlush = flushAll;
