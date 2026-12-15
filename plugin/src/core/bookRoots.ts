// Which book owns a path. Pure.

export function isInside(root: string, path: string): boolean {
  return root === "" ? true : path.startsWith(root + "/");
}

/** The book (by root folder) that owns a path: the deepest root containing it. */
export function owningRoot(roots: string[], path: string): string | null {
  let best: string | null = null;
  for (const r of roots) {
    if (isInside(r, path) && (best === null || r.length > best.length)) best = r;
  }
  return best;
}

/**
 * When each book was last edited: the newest modified time of any file the book owns (its pages and its BOOKSPACE.md; a
 * file inside a nested book belongs to that book, not to this one). A book with no files gets 0.
 */
export function lastEditedByRoot(roots: string[], files: { path: string; mtime: number }[]): Map<string, number> {
  const out = new Map<string, number>(roots.map((r) => [r, 0]));
  for (const f of files) {
    const owner = owningRoot(roots, f.path);
    if (owner !== null && f.mtime > (out.get(owner) ?? 0)) out.set(owner, f.mtime);
  }
  return out;
}

/** The books newest-edited first; equal times keep their order by title, then folder. */
export function byLastEdited<T extends { root: string }>(books: T[], edited: Map<string, number>, titleOf: (b: T) => string): T[] {
  const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  return [...books].sort((a, b) => (edited.get(b.root) ?? 0) - (edited.get(a.root) ?? 0) || cmp(titleOf(a), titleOf(b)) || cmp(a.root, b.root));
}
