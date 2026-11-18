// Pure decisions for the two "reveal" features: which book owns a path, and whether a
// Files-explorer item should offer "Reveal in Bookspaces". No obsidian import.

/** The deepest book root containing `path` ("" is the vault root and contains everything). */
export function ownerOf(roots: string[], path: string): string | null {
  let best: string | null = null;
  for (const r of roots) {
    const inside = r === "" || path.startsWith(r + "/");
    if (inside && (best === null || r.length > best.length)) best = r;
  }
  return best;
}

export type RevealTarget =
  | { kind: "book"; root: string } // a book's root folder: show that book
  | { kind: "page"; root: string; path: string }; // a file inside a book: show the book, reveal the row

/**
 * What "Reveal in Bookspaces" should do for an explorer item, or null to not offer it.
 * A folder qualifies only if it is itself a book root; a file qualifies if a book contains it.
 * `path` is vault-relative; the vault root folder is "".
 */
export function revealTarget(roots: string[], path: string, isFolder: boolean): RevealTarget | null {
  if (isFolder) return roots.includes(path) ? { kind: "book", root: path } : null;
  const root = ownerOf(roots, path);
  return root === null ? null : { kind: "page", root, path };
}
