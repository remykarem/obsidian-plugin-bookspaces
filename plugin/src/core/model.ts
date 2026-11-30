// Turns a parsed Book into the flat list of rows the panel draws.
// Pure: no Obsidian imports, so it can be tested on its own.

import type { Book, Entry } from "./parser";
import { buildItems } from "./modelBuild";
import { emitItems } from "./modelEmit";
import type { Covering, DisplayTitle, Resolved, Resolver, Row, ViewState } from "./modelTypes";

export type { CollapseMode, Covering, DisplayTitle, Resolved, Resolver, Row, ViewState } from "./modelTypes";

export function buildRows(book: Book, resolver: Resolver, state: ViewState, displayTitle?: DisplayTitle, covering?: Covering): Row[] {
  const filter = state.filter.trim().toLowerCase();
  // Build every entry first so parts can ask "is anything below me visible?"
  const { items, partNumbers } = buildItems({ book, resolver, displayTitle, covering, filter, activePath: state.activePath });
  const rows: Row[] = [];
  emitItems({ book, state, filter, partNumbers, rows }, items);
  return rows;
}

function collectPaths(book: Book, resolver: Resolver, keep: (r: Resolved) => boolean): Set<string> {
  const out = new Set<string>();
  const visit = (e: Entry) => {
    if (e.target && e.target.kind !== "external") {
      const r = resolver.resolve(e.target);
      if (r && keep(r)) out.add(r.path);
    }
    e.children.forEach(visit);
  };
  for (const n of book.nodes) if (n.type === "entry") visit(n);
  return out;
}

/** Vault paths of every file some entry in the book links to. */
export const referencedPaths = (book: Book, resolver: Resolver): Set<string> => collectPaths(book, resolver, () => true);

/** The linked Markdown pages only: the ones that get a progress dot and count in the percentage. */
export const pagePaths = (book: Book, resolver: Resolver): Set<string> => collectPaths(book, resolver, (r) => !r.ext);
