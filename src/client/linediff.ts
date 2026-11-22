// Différences ligne à ligne entre deux versions d'un texte, comme les marques de VS Code :
// lignes ajoutées, lignes modifiées, et endroits où des lignes ont été retirées.

export type LineChange =
  // Lignes [start, end) du nouveau texte (indices à partir de 0).
  | { kind: 'added' | 'modified'; start: number; end: number; removed: number }
  // Lignes retirées juste avant la ligne « start » du nouveau texte (start = longueur du texte : à la fin).
  | { kind: 'deleted'; start: number; end: number; removed: number };

// Au-delà, la comparaison détaillée coûterait trop : le bloc différent est marqué comme modifié d'un seul tenant.
const MAX_CELLS = 4_000_000;

export function diffLines(before: string[], after: string[]): LineChange[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const a = before.slice(head, before.length - tail);
  const b = after.slice(head, after.length - tail);
  if (!a.length && !b.length) return [];
  if (!a.length) return [{ kind: 'added', start: head, end: head + b.length, removed: 0 }];
  if (!b.length) return [{ kind: 'deleted', start: head, end: head, removed: a.length }];
  if (a.length * b.length > MAX_CELLS)
    return [{ kind: 'modified', start: head, end: head + b.length, removed: a.length }];

  // Plus longue sous-suite commune (programmation dynamique, depuis la fin).
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] =
        a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }

  const out: LineChange[] = [];
  let removed = 0;
  let addedFrom = -1;
  const flush = (j: number) => {
    const start = addedFrom < 0 ? j : addedFrom;
    if (addedFrom >= 0) out.push({ kind: removed ? 'modified' : 'added', start: head + start, end: head + j, removed });
    else if (removed) out.push({ kind: 'deleted', start: head + j, end: head + j, removed });
    removed = 0;
    addedFrom = -1;
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush(j);
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i * w + j + 1] >= lcs[(i + 1) * w + j])) {
      if (addedFrom < 0) addedFrom = j;
      j++;
    } else {
      removed++;
      i++;
    }
  }
  flush(m);
  return out;
}
