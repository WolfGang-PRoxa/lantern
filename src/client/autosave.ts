// Enregistrements automatiques en attente (texte des chapitres) : Commit et push les termine avant de
// lister les fichiers modifiés, pour que rien de ce qui vient d'être tapé ne manque.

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
