// Reading progress, pure: which pages of a book are read, counting, and following renames and deletes.
// Progress maps a book root to the vault paths of its read pages.

export type Progress = Map<string, Set<string>>;

const underOrAt = (path: string, base: string) => path === base || path.startsWith(base + "/");

/** The saved form: `{ root: [paths] }`. Anything malformed is dropped. */
export function progressFromData(raw: unknown): Progress {
  const out: Progress = new Map();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const [root, list] of Object.entries(raw)) {
    const paths = Array.isArray(list) ? list.filter((p): p is string => typeof p === "string") : [];
    if (paths.length) out.set(root, new Set(paths));
  }
  return out;
}

/** The saved form, sorted so the file only changes when the progress does. */
export function progressToData(p: Progress): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const root of [...p.keys()].sort()) {
    const paths = p.get(root)!;
    if (paths.size) out[root] = [...paths].sort();
  }
  return out;
}

export interface BookProgress {
  read: number;
  total: number;
  /** Whole percent, floored; null when the book has no real pages. */
  percent: number | null;
}

/** `pages`: the distinct real pages of the book. Read paths that are not among them are stale and ignored. */
export function bookProgress(pages: ReadonlySet<string>, read: ReadonlySet<string> | undefined): BookProgress {
  let n = 0;
  if (read) for (const p of read) if (pages.has(p)) n++;
  return { read: n, total: pages.size, percent: pages.size ? Math.floor((n * 100) / pages.size) : null };
}

/** Where `path` goes when `from` (a file or a folder) is renamed to `to`; null when it is not affected. */
export function relocatePath(path: string, from: string, to: string): string | null {
  if (!underOrAt(path, from)) return null;
  return to + path.slice(from.length);
}

/** A copy with every path and book root under `from` moved to `to`; null when nothing changed. */
export function relocateProgress(p: Progress, from: string, to: string): Progress | null {
  if (from === to) return null;
  let changed = false;
  const out: Progress = new Map();
  for (const [root, paths] of p) {
    const newRoot = relocatePath(root, from, to) ?? root;
    const moved = new Set<string>();
    for (const path of paths) {
      const next = relocatePath(path, from, to);
      if (next !== null) changed = true;
      moved.add(next ?? path);
    }
    if (newRoot !== root) changed = true;
    const have = out.get(newRoot);
    out.set(newRoot, have ? new Set([...have, ...moved]) : moved);
  }
  return changed ? out : null;
}

/** A copy without `path` (a file, or a folder and everything in it) and without books rooted there; null when nothing changed. */
export function dropPath(p: Progress, path: string): Progress | null {
  let changed = false;
  const out: Progress = new Map();
  for (const [root, paths] of p) {
    if (underOrAt(root, path)) {
      changed = true;
      continue;
    }
    const kept = new Set([...paths].filter((x) => !underOrAt(x, path)));
    if (kept.size !== paths.size) changed = true;
    if (kept.size) out.set(root, kept);
  }
  return changed ? out : null;
}
