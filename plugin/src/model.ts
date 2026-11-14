// Turns a parsed Book into the flat list of rows the panel draws.
// Pure: no Obsidian imports, so it can be tested on its own.

import type { Book, Entry, Node, Separator, StubKind, Target } from "./parser";

export interface Resolved {
  path: string;
  /** true when the file has nothing beyond its title */
  empty: boolean;
}

export interface Resolver {
  /** Returns null when the target doesn't exist. */
  resolve(target: Target): Resolved | null;
}

export interface ViewState {
  /** Keys whose collapsed state is flipped from the default. */
  toggled: Set<string>;
  filter: string;
  activePath: string | null;
  /**
   * When true, ancestors of the active page (and its part) are opened, and
   * `toggled` is updated so they stay open. The user can still collapse them later.
   */
  reveal?: boolean;
}

export type Row =
  | { kind: "part"; key: string; title: string; number: string | null; collapsed: boolean; line: number }
  | { kind: "separator"; key: string; line: number }
  | {
      kind: "entry";
      key: string;
      /** 0-based source line in SYLLABUS.md, used by edit mode */
      line: number;
      title: string;
      depth: number;
      number: string | null;
      /** vault path to open, when the entry points at a real file */
      path: string | null;
      href: string | null;
      stub: StubKind | null;
      hasChildren: boolean;
      collapsed: boolean;
      active: boolean;
    };

function defaultCollapsed(book: Book, depth: number): boolean {
  const e = book.options.expand;
  return e !== "all" && depth >= e - 1;
}

interface Built {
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

function stubKind(book: Book, entry: Entry, resolved: Resolved | null): StubKind | null {
  const wanted = book.options.stubs;
  if (entry.target === null) return wanted.includes("draft") ? "draft" : null;
  if (entry.target.kind === "external") return null;
  if (!resolved) return wanted.includes("missing") ? "missing" : null;
  if (resolved.empty && wanted.includes("empty")) return "empty";
  return null;
}

function buildEntry(
  book: Book,
  resolver: Resolver,
  entry: Entry,
  parentKey: string,
  depth: number,
  number: string | null,
  siblingTitles: Map<string, number>,
  filter: string,
  activePath: string | null,
): Built {
  const n = siblingTitles.get(entry.title) ?? 0;
  siblingTitles.set(entry.title, n + 1);
  const key = `${parentKey}/${entry.title}${n ? `~${n}` : ""}`;
  const resolved = entry.target && entry.target.kind !== "external" ? resolver.resolve(entry.target) : null;

  const childTitles = new Map<string, number>();
  const children = entry.children.map((c, i) =>
    buildEntry(book, resolver, c, key, depth + 1, number ? `${number}.${i + 1}` : null, childTitles, filter, activePath),
  );
  const matches = !!filter && entry.title.toLowerCase().includes(filter);
  return {
    entry,
    key,
    depth,
    number,
    resolved,
    stub: stubKind(book, entry, resolved),
    children,
    matches,
    subtreeMatches: matches || children.some((c) => c.subtreeMatches),
    containsActive:
      (!!activePath && resolved?.path === activePath) || children.some((c) => c.containsActive),
  };
}

export function buildRows(book: Book, resolver: Resolver, state: ViewState): Row[] {
  const filter = state.filter.trim().toLowerCase();
  const rows: Row[] = [];
  const topTitles = new Map<string, number>();
  // Numbering: items before the first part are 1, 2, ...; each part takes the next number
  // (a part is a chapter itself); entries under a part are N.1, N.2, ...; children N.1.1.
  let unit = 0;
  let partNo: string | null = null;
  let inPart = 0;
  const partNumbers = new Map<number, string>(); // part source line -> its number

  // Build every entry first so parts can ask "is anything below me visible?"
  type Item =
    | { node: Node; built?: undefined }
    | { node: Entry; built: Built };
  const items: Item[] = book.nodes.map((node) => {
    if (node.type === "part") {
      unit += 1;
      partNo = String(unit);
      inPart = 0;
      partNumbers.set(node.line, partNo);
      return { node };
    }
    if (node.type !== "entry") return { node };
    let number: string | null = null;
    if (partNo) {
      inPart += 1;
      number = `${partNo}.${inPart}`;
    } else {
      unit += 1;
      number = String(unit);
    }
    const built = buildEntry(
      book,
      resolver,
      node,
      "",
      0,
      book.options.numbered ? number : null,
      topTitles,
      filter,
      state.activePath,
    );
    return { node, built };
  });

  const emitEntry = (b: Built) => {
    if (filter && !b.subtreeMatches) return;
    const dflt = defaultCollapsed(book, b.depth);
    if (state.reveal && !filter && book.options.collapsible && b.containsActive && b.children.length) {
      // want collapsed === false, i.e. toggled.has(key) === dflt
      if (dflt) state.toggled.add(b.key);
      else state.toggled.delete(b.key);
    }
    const collapsed = filter || !book.options.collapsible ? false : dflt !== state.toggled.has(b.key);
    const href = b.entry.target?.kind === "external" ? b.entry.target.url : null;
    rows.push({
      kind: "entry",
      key: b.key,
      line: b.entry.line,
      title: b.entry.title,
      depth: b.depth,
      number: b.number,
      path: b.resolved?.path ?? null,
      href,
      stub: b.stub,
      hasChildren: b.children.length > 0,
      collapsed,
      active: !!state.activePath && b.resolved?.path === state.activePath,
    });
    if (!collapsed) for (const c of b.children) emitEntry(c);
  };

  // Group: a part owns everything until the next part.
  let i = 0;
  let partCount = 0;
  while (i < items.length) {
    const it = items[i];
    if (it.node.type === "part") {
      let j = i + 1;
      while (j < items.length && items[j].node.type !== "part") j++;
      const group = items.slice(i + 1, j);
      const anyVisible =
        !filter || group.some((g) => g.built && g.built.subtreeMatches);
      if (anyVisible) {
        const key = `part:${it.node.title}${partCount ? `~${partCount}` : ""}`;
        if (state.reveal && !filter && book.options.collapsible && group.some((g) => g.built?.containsActive)) {
          state.toggled.delete(key);
        }
        const collapsed = filter || !book.options.collapsible ? false : state.toggled.has(key);
        rows.push({
          kind: "part",
          key,
          title: it.node.title,
          number: book.options.numbered ? (partNumbers.get(it.node.line) ?? null) : null,
          collapsed,
          line: it.node.line,
        });
        if (!collapsed) {
          for (const g of group) {
            if (g.built) emitEntry(g.built);
            else if (g.node.type === "separator" && !filter)
              rows.push({ kind: "separator", key: `sep:${g.node.line}`, line: g.node.line });
          }
        } else {
          // Collapsing a part hides its entries, but the separator that follows it stays,
          // so collapsed parts keep the grouping they have when open.
          for (const sep of trailingSeparators(group)) {
            rows.push({ kind: "separator", key: `sep:${sep.line}`, line: sep.line });
          }
        }
      }
      partCount += 1;
      i = j;
    } else {
      if (it.built) emitEntry(it.built);
      else if (it.node.type === "separator" && !filter)
        rows.push({ kind: "separator", key: `sep:${it.node.line}`, line: it.node.line });
      i += 1;
    }
  }
  return rows;
}

/** The separators at the very end of a part's group, i.e. the ones sitting just before the next part. */
function trailingSeparators(group: { node: Node }[]): Separator[] {
  const out: Separator[] = [];
  for (let k = group.length - 1; k >= 0 && group[k].node.type === "separator"; k--) {
    out.unshift(group[k].node as Separator);
  }
  return out;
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
