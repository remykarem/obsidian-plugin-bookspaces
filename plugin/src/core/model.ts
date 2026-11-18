// Turns a parsed Book into the flat list of rows the panel draws.
// Pure: no Obsidian imports, so it can be tested on its own.

import type { Book, Entry } from "./parser";
import { buildItems } from "./modelBuild";
import { emitItems } from "./modelEmit";
import type { DisplayTitle, Resolver, Row, ViewState } from "./modelTypes";

export type { CollapseMode, DisplayTitle, Resolved, Resolver, Row, ViewState } from "./modelTypes";

export function buildRows(book: Book, resolver: Resolver, state: ViewState, displayTitle?: DisplayTitle): Row[] {
  const filter = state.filter.trim().toLowerCase();
  // Build every entry first so parts can ask "is anything below me visible?"
  const { items, partNumbers } = buildItems({ book, resolver, displayTitle, filter, activePath: state.activePath });
  const rows: Row[] = [];
  emitItems({ book, state, filter, partNumbers, rows }, items);
  return rows;
}

/** Vault paths of every file some entry in the book links to. */
export function referencedPaths(book: Book, resolver: Resolver): Set<string> {
  const out = new Set<string>();
  const visit = (e: Entry) => {
    if (e.target && e.target.kind !== "external") {
      const r = resolver.resolve(e.target);
      if (r) out.add(r.path);
    }
    e.children.forEach(visit);
  };
  for (const n of book.nodes) if (n.type === "entry") visit(n);
  return out;
}
