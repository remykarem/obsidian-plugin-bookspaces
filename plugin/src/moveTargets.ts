// Pure helpers for "where can this entry go?". No Obsidian imports.

import { parseSyllabus, walkEntries, type Entry } from "./parser";

/** The entry at `line` together with the lines of everything nested under it, or null. */
export function entryBlockLines(text: string, line: number): Set<number> | null {
  let found: Entry | null = null;
  walkEntries(parseSyllabus(text).nodes, (e) => {
    if (e.line === line) found = e;
  });
  if (!found) return null;
  const out = new Set<number>();
  walkEntries([found], (e) => out.add(e.line));
  return out;
}

/** The last top-level entry under a part heading (before the next part), or null if it has none. */
export function lastEntryOfPart(text: string, partLine: number): Entry | null {
  const { nodes } = parseSyllabus(text);
  const start = nodes.findIndex((n) => n.type === "part" && n.line === partLine);
  if (start < 0) return null;
  let last: Entry | null = null;
  for (let i = start + 1; i < nodes.length && nodes[i].type !== "part"; i++) {
    const n = nodes[i];
    if (n.type === "entry") last = n;
  }
  return last;
}
