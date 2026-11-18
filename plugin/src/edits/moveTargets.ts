// Pure helpers for "where can this entry go?". No Obsidian imports.

import { parseBookspace, walkEntries, type Entry } from "../core/parser";

/** The entry at `line` together with the lines of everything nested under it, or null. */
export function entryBlockLines(text: string, line: number): Set<number> | null {
  let found: Entry | null = null;
  walkEntries(parseBookspace(text).nodes, (e) => {
    if (e.line === line) found = e;
  });
  if (!found) return null;
  const out = new Set<number>();
  walkEntries([found], (e) => out.add(e.line));
  return out;
}

/** The last top-level entry in a part's scope (before the first separator or next part), or null if it has none. */
export function lastEntryOfPart(text: string, partLine: number): Entry | null {
  const { nodes } = parseBookspace(text);
  const start = nodes.findIndex((n) => n.type === "part" && n.line === partLine);
  if (start < 0) return null;
  let last: Entry | null = null;
  for (let i = start + 1; i < nodes.length && nodes[i].type === "entry"; i++) {
    last = nodes[i] as Entry;
  }
  return last;
}
