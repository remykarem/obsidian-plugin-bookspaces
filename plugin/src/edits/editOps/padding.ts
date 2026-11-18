// Insert one line with blank-line padding consistent with its neighbours.
import { ITEM, PART, SEP, blank, out, type Doc, type EditResult } from "./doc";

export type LineKind = "entry" | "part" | "separator";

/** Are parts in this file usually written with no blank line before the list? */
function partsTight(d: Doc): boolean {
  let tight = 0;
  let spaced = 0;
  for (const n of d.nodes) {
    if (n.type !== "part") continue;
    const next = d.lines[n.line + 1];
    if (next !== undefined && ITEM.test(next)) tight++;
    else if (blank(next) && ITEM.test(d.lines[n.line + 2] ?? "")) spaced++;
  }
  return tight > spaced;
}

/** Index just after the last non-blank line, i.e. where end-of-file appends go. */
function endIndex(d: Doc): number {
  let i = d.lines.length - 1;
  while (i >= 0 && blank(d.lines[i])) i--;
  return i + 1;
}

function wantBlankBefore(d: Doc, idx: number, prev: string | undefined, kind: LineKind, tight: boolean): boolean {
  if (prev === undefined || blank(prev)) return false;
  if (kind !== "entry") return true;
  if (PART.test(prev)) return !tight;
  return SEP.test(prev) || idx === d.body;
}

function wantBlankAfter(prev: string | undefined, next: string | undefined, kind: LineKind, tight: boolean): boolean {
  if (blank(next)) return false;
  if (kind === "separator") return true;
  if (kind === "part") return !(ITEM.test(next!) && tight);
  const prevItem = prev !== undefined && ITEM.test(prev);
  return !prevItem && (PART.test(next!) || SEP.test(next!));
}

/** Insert one structural/entry line at idx with blank lines consistent with its neighbours. */
export function insertLine(d: Doc, idx: number, newLine: string, kind: LineKind): EditResult {
  const bodyEnd = d.lines.length - (d.lines[d.lines.length - 1] === "" ? 1 : 0);
  if (idx >= bodyEnd) idx = endIndex(d);
  const prev = idx > 0 ? d.lines[idx - 1] : undefined;
  const next = d.lines[idx];
  const tight = partsTight(d);
  const before = wantBlankBefore(d, idx, prev, kind, tight);
  const after = wantBlankAfter(prev, next, kind, tight);
  const ins: string[] = [];
  if (before) ins.push("");
  ins.push(newLine);
  if (after) ins.push("");
  const lines = d.lines.slice(0, idx).concat(ins, d.lines.slice(idx));
  return out(d, lines, idx + (before ? 1 : 0));
}
