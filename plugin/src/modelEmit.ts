// Turns built items into rows: collapsed state (mode XOR flip), entry rows, part groups. Pure
// apart from the documented `state.toggled` update when `state.reveal` is set.

import type { Book, Node, Separator } from "./parser";
import type { Built, Item } from "./modelBuild";
import type { Row, ViewState } from "./modelTypes";

export interface EmitCtx {
  book: Book;
  state: ViewState;
  filter: string;
  partNumbers: Map<number, string>;
  rows: Row[];
}

/** Key of a part; `count` is how many parts precede it in the book. */
export function partKey(title: string, count: number): string {
  return `part:${title}${count ? `~${count}` : ""}`;
}

function shouldReveal(ctx: EmitCtx, containsActive: boolean): boolean {
  return !!ctx.state.reveal && !ctx.filter && ctx.book.options.collapsible && containsActive;
}

/**
 * Collapsed state of a node: the mode XOR its flip. When revealing, the flip is set so the
 * node ends up open (this updates `state.toggled`).
 */
function nodeCollapsed(ctx: EmitCtx, key: string, reveal: boolean): boolean {
  const base = ctx.state.mode === "collapsed";
  const { toggled } = ctx.state;
  if (reveal) {
    // want collapsed === false, i.e. toggled.has(key) === base
    if (base) toggled.add(key);
    else toggled.delete(key);
  }
  if (ctx.filter || !ctx.book.options.collapsible) return false;
  return base !== toggled.has(key);
}

function pushSeparator(ctx: EmitCtx, sep: Separator): void {
  ctx.rows.push({ kind: "separator", key: `sep:${sep.line}`, line: sep.line });
}

function emitEntry(ctx: EmitCtx, b: Built): void {
  if (ctx.filter && !b.subtreeMatches) return;
  const collapsed = nodeCollapsed(ctx, b.key, shouldReveal(ctx, b.containsActive) && b.children.length > 0);
  const target = b.entry.target;
  ctx.rows.push({
    kind: "entry",
    key: b.key,
    line: b.entry.line,
    title: b.entry.title,
    label: b.label,
    depth: b.depth,
    number: b.number,
    path: b.resolved?.path ?? null,
    href: target?.kind === "external" ? target.url : null,
    stub: b.stub,
    hasChildren: b.children.length > 0,
    collapsed,
    active: !!ctx.state.activePath && b.resolved?.path === ctx.state.activePath,
  });
  if (!collapsed) for (const c of b.children) emitEntry(ctx, c);
}

/** Emits an entry, or a separator (hidden while filtering). */
function emitItem(ctx: EmitCtx, it: Item): void {
  if (it.built) emitEntry(ctx, it.built);
  else if (it.node.type === "separator" && !ctx.filter) pushSeparator(ctx, it.node);
}

/** The separators at the very end of a part's group, i.e. the ones sitting just before the next part. */
function trailingSeparators(group: { node: Node }[]): Separator[] {
  const out: Separator[] = [];
  for (let k = group.length - 1; k >= 0 && group[k].node.type === "separator"; k--) {
    out.unshift(group[k].node as Separator);
  }
  return out;
}

function emitPart(ctx: EmitCtx, part: Item, group: Item[], partCount: number): void {
  if (part.node.type !== "part") return;
  if (ctx.filter && !group.some((g) => g.built?.subtreeMatches)) return;
  const { title, line } = part.node;
  const key = partKey(title, partCount);
  const collapsed = nodeCollapsed(ctx, key, shouldReveal(ctx, group.some((g) => g.built?.containsActive)));
  const number = ctx.book.options.numbered ? (ctx.partNumbers.get(line) ?? null) : null;
  ctx.rows.push({ kind: "part", key, title, number, collapsed, line });
  if (!collapsed) {
    for (const g of group) emitItem(ctx, g);
    return;
  }
  // Collapsing a part hides its entries, but the separator that follows it stays,
  // so collapsed parts keep the grouping they have when open.
  for (const sep of trailingSeparators(group)) pushSeparator(ctx, sep);
}

/** Group: a part owns everything until the next part. */
export function emitItems(ctx: EmitCtx, items: Item[]): void {
  let i = 0;
  let partCount = 0;
  while (i < items.length) {
    if (items[i].node.type !== "part") {
      emitItem(ctx, items[i]);
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < items.length && items[j].node.type !== "part") j++;
    emitPart(ctx, items[i], items.slice(i + 1, j), partCount);
    partCount += 1;
    i = j;
  }
}
