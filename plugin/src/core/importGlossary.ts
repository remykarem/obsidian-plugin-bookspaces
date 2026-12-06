// Which books a book imports the glossary of: the hand-editable list `bookspaceImportGlossary` (root folder paths)
// resolved against the books that exist. Pure.

export interface ResolvedImports {
  /** Root folder paths of the books imported, in list order, each once. */
  roots: string[];
  warnings: string[];
}

/** A root folder path as books are keyed: no leading or trailing slash ("" is the vault root). */
export const normalizeRoot = (p: string): string => p.trim().replace(/^\/+|\/+$/g, "");

/**
 * The imports of the book at `selfRoot` from its listed paths. A path that is the book itself, a repeat, or not a
 * known book is ignored and said so in `warnings`. Imports are never followed: only the list of this one book is read.
 */
export function resolveImports(selfRoot: string, listed: readonly string[], knownRoots: readonly string[]): ResolvedImports {
  const self = normalizeRoot(selfRoot);
  const known = new Set(knownRoots.map(normalizeRoot));
  const roots: string[] = [];
  const warnings: string[] = [];
  for (const raw of listed) {
    const p = normalizeRoot(raw);
    const shown = JSON.stringify(raw);
    if (p === self) warnings.push(`bookspaceImportGlossary: ${shown} is this book itself; ignored`);
    else if (roots.includes(p)) warnings.push(`bookspaceImportGlossary: ${shown} is listed twice; ignored`);
    else if (!known.has(p)) warnings.push(`bookspaceImportGlossary: ${shown} is not a book in this vault; ignored`);
    else roots.push(p);
  }
  return { roots, warnings };
}
