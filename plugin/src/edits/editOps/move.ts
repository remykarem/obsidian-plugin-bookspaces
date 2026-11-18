// Move up/down and indent/outdent operations.
import type { Entry } from "../../core/parser";
import { indentOf, load, out, type Doc, type EditResult } from "./doc";
import { endLine, locate } from "./locate";
import { detectUnit, reindent, width } from "./indentation";

function swapSiblings(d: Doc, a: Entry, b: Entry, moved: "a" | "b"): EditResult {
  const a0 = a.line;
  const a1 = endLine(a);
  const b0 = b.line;
  const b1 = endLine(b);
  const ia = indentOf(d.lines[a0]);
  const ib = indentOf(d.lines[b0]);
  const blockA = reindent(d.lines, a0, a1, ia, ib);
  const blockB = reindent(d.lines, b0, b1, ib, ia);
  const gap = d.lines.slice(a1 + 1, b0);
  const lines = d.lines
    .slice(0, a0)
    .concat(blockB, gap, blockA, d.lines.slice(b1 + 1));
  return out(d, lines, moved === "b" ? a0 : a0 + (b1 - a1));
}

/** Swap an entry (with its subtree) with the previous sibling. Null at the first position. */
export function moveUp(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === 0) return null;
  return swapSiblings(d, loc.siblings[loc.index - 1], loc.entry, "b");
}

/** Swap an entry (with its subtree) with the next sibling. Null at the last position. */
export function moveDown(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === loc.siblings.length - 1) return null;
  return swapSiblings(d, loc.entry, loc.siblings[loc.index + 1], "a");
}

/**
 * Make the entry the last child of its previous sibling. The subtree moves to directly after
 * that sibling's subtree (comment/blank lines between them end up after the moved block) and
 * is re-indented one level. Null if there is no previous sibling.
 */
export function indent(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === 0) return null;
  const p = loc.siblings[loc.index - 1];
  const e = loc.entry;
  const e0 = e.line;
  const e1 = endLine(e);
  const p1 = endLine(p);
  const from = indentOf(d.lines[e0]);
  const to = p.children.length
    ? indentOf(d.lines[p.children[p.children.length - 1].line])
    : indentOf(d.lines[p.line]) + detectUnit(d);
  const block = reindent(d.lines, e0, e1, from, to);
  const gap = d.lines.slice(p1 + 1, e0);
  const lines = d.lines.slice(0, p1 + 1).concat(block, gap, d.lines.slice(e1 + 1));
  return out(d, lines, p1 + 1);
}

/** Align later siblings deeper than the entry's first child to that child's indent. */
function alignLaterSiblings(lines: string[], siblings: Entry[], c1: string): void {
  for (const s of siblings) {
    const si = indentOf(lines[s.line]);
    if (width(si) > width(c1)) {
      const s1 = endLine(s);
      lines.splice(s.line, s1 - s.line + 1, ...reindent(lines, s.line, s1, si, c1));
    }
  }
}

/**
 * Move an entry out one level so it follows its parent. Standard outliner behaviour: the
 * entry's later siblings stay where they are in the text and therefore become its children
 * (after its existing children). Only the entry's own subtree is re-indented, except that a
 * later sibling deeper than the entry's first child is aligned to it so it cannot be captured
 * by that child. Null if the entry is top-level.
 */
export function outdent(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || !loc.parent) return null;
  const e = loc.entry;
  const from = indentOf(d.lines[e.line]);
  const to = indentOf(d.lines[loc.parent.line]);
  const lines = d.lines.slice();
  const e1 = endLine(e);
  lines.splice(e.line, e1 - e.line + 1, ...reindent(d.lines, e.line, e1, from, to));
  if (e.children.length) {
    alignLaterSiblings(lines, loc.siblings.slice(loc.index + 1), indentOf(lines[e.children[0].line]));
  }
  return out(d, lines, e.line);
}
