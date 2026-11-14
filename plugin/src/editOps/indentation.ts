// Indent-unit detection and prefix re-indentation.
import type { Entry } from "../parser";
import { blank, bulletOf, indentOf, type Doc } from "./doc";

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

/** Replace `from` with `to` as the leading indent of every non-blank line in the range. */
export function reindent(lines: string[], a: number, b: number, from: string, to: string): string[] {
  const res: string[] = [];
  for (let k = a; k <= b; k++) {
    const l = lines[k];
    res.push(!blank(l) && l.startsWith(from) ? to + l.slice(from.length) : l);
  }
  return res;
}

export function width(ws: string): number {
  let w = 0;
  for (const ch of ws) w += ch === "\t" ? 4 : 1;
  return w;
}
