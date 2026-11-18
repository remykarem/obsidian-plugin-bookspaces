// Indent-unit detection and prefix re-indentation.
import type { Entry } from "../../core/parser";
import { ITEM, blank, bulletOf, indentOf, type Doc } from "./doc";

/** Indent unit: taken from the first nested item in document order; default two spaces. */
export function detectUnit(d: Doc): string {
  let unit: string | null = null;
  const visit = (e: Entry) => {
    if (unit !== null) return;
    if (e.children.length) {
      const pi = indentOf(d.lines[e.line]);
      const ci = indentOf(d.lines[e.children[0].line]);
      if (ci.startsWith(pi) && ci.length > pi.length) {
        unit = ci.slice(pi.length);
        return;
      }
    }
    e.children.forEach(visit);
  };
  for (const n of d.nodes) if (n.type === "entry") visit(n);
  return unit ?? "  ";
}

export function defaultBullet(d: Doc): string {
  for (const n of d.nodes) if (n.type === "entry") return bulletOf(d.lines[n.line]);
  return "-";
}

const isItem = (l: string) => ITEM.test(l);

/** Shift an item line's indent by `delta` columns (tab = 4), rewriting it in spaces. */
function shiftIndent(l: string, delta: number): string {
  const ind = indentOf(l);
  return " ".repeat(Math.max(0, width(ind) + delta)) + l.slice(ind.length);
}

/**
 * Replace `from` with `to` as the leading indent of every non-blank line in the range.
 *
 * Normally that is an exact prefix swap, which keeps the file's own indent characters. If some
 * ITEM lines don't start with `from` (a file mixing tabs and spaces), swapping only the ones that
 * do would change how the lines nest relative to each other. In that case every item line is
 * shifted by the same number of columns instead, so the subtree keeps its shape. Lines that are
 * not items (comments, fenced text) are only touched when they start with `from`, as before.
 */
export function reindent(lines: string[], a: number, b: number, from: string, to: string): string[] {
  const range = lines.slice(a, b + 1);
  const items = range.filter((l) => !blank(l) && isItem(l));
  const uniform = items.every((l) => l.startsWith(from));
  const delta = width(to) - width(from);
  return range.map((l) => {
    if (blank(l)) return l;
    if (!uniform && isItem(l)) return shiftIndent(l, delta);
    return l.startsWith(from) ? to + l.slice(from.length) : l;
  });
}

export function width(ws: string): number {
  let w = 0;
  for (const ch of ws) w += ch === "\t" ? 4 : 1;
  return w;
}
