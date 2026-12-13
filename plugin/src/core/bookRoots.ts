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
