// Builds the entry tree (keys, numbering, stub kinds, filter matches). Pure.

import type { Book, Entry, Node, StubKind } from "./parser";
import type { Resolved, Resolver } from "./modelTypes";

export interface Built {
  entry: Entry;
  key: string;
  depth: number;
  number: string | null;
  resolved: Resolved | null; // null for draft stubs and for missing targets
  stub: StubKind | null;
  children: Built[];
  matches: boolean; // own title matches the filter
  subtreeMatches: boolean;
  containsActive: boolean; // this entry or a descendant is the active page
}

/** A top-level node, with its built tree when it is an entry. */
export type Item = { node: Node; built?: undefined } | { node: Entry; built: Built };

export interface BuildCtx {
  book: Book;
  resolver: Resolver;
  filter: string;
  activePath: string | null;
}

function stubKind(book: Book, entry: Entry, resolved: Resolved | null): StubKind | null {
  const wanted = book.options.stubs;
  if (entry.target === null) return wanted.includes("draft") ? "draft" : null;
  if (entry.target.kind === "external") return null;
  if (!resolved) return wanted.includes("missing") ? "missing" : null;
  if (resolved.empty && wanted.includes("empty")) return "empty";
  return null;
}

/** Key is unique among siblings: repeated titles get a ~N suffix. */
function entryKey(parentKey: string, title: string, siblingTitles: Map<string, number>): string {
  const n = siblingTitles.get(title) ?? 0;
  siblingTitles.set(title, n + 1);
  return `${parentKey}/${title}${n ? `~${n}` : ""}`;
}

export function buildEntry(
  ctx: BuildCtx,
  entry: Entry,
  parentKey: string,
  depth: number,
  number: string | null,
  siblingTitles: Map<string, number>,
): Built {
  const key = entryKey(parentKey, entry.title, siblingTitles);
  const resolved =
    entry.target && entry.target.kind !== "external" ? ctx.resolver.resolve(entry.target) : null;
  const childTitles = new Map<string, number>();
  const children = entry.children.map((c, i) =>
    buildEntry(ctx, c, key, depth + 1, number ? `${number}.${i + 1}` : null, childTitles),
  );
  const matches = !!ctx.filter && entry.title.toLowerCase().includes(ctx.filter);
  return {
    entry,
    key,
    depth,
    number,
    resolved,
    stub: stubKind(ctx.book, entry, resolved),
    children,
    matches,
    subtreeMatches: matches || children.some((c) => c.subtreeMatches),
    containsActive:
      (!!ctx.activePath && resolved?.path === ctx.activePath) || children.some((c) => c.containsActive),
  };
}

/**
 * Numbering: items before the first part are 1, 2, ...; each part takes the next number
 * (a part is a chapter itself); entries under a part are N.1, N.2, ...; children N.1.1.
 */
export function buildItems(ctx: BuildCtx): { items: Item[]; partNumbers: Map<number, string> } {
  let unit = 0;
  let partNo: string | null = null;
  let inPart = 0;
  const partNumbers = new Map<number, string>(); // part source line -> its number
  const topTitles = new Map<string, number>();
  const items: Item[] = ctx.book.nodes.map((node) => {
    if (node.type === "part") {
      unit += 1;
      partNo = String(unit);
      inPart = 0;
      partNumbers.set(node.line, partNo);
      return { node };
    }
    if (node.type !== "entry") return { node };
    let number: string;
    if (partNo) {
      inPart += 1;
      number = `${partNo}.${inPart}`;
    } else {
      unit += 1;
      number = String(unit);
    }
    const built = buildEntry(ctx, node, "", 0, ctx.book.options.numbered ? number : null, topTitles);
    return { node, built };
  });
  return { items, partNumbers };
}
