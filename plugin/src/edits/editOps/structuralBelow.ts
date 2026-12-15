// Inserting below a selected part heading or separator (not an entry). A part's "below" is after
// its whole scope (its items, up to the next `---` or `# Part`); a separator's is right after it.
import { partScopeEnd } from "../../core/partScope";
import { bulletOf, indentOf, load, type Doc, type EditResult } from "./doc";
import { defaultBullet } from "./indentation";
import { insertLine } from "./padding";
import { insertPart, insertSeparator } from "./structural";

/** Index of the top-level node of this type at `line`, or -1. */
const indexOf = (d: Doc, type: "part" | "separator", line: number): number =>
  d.nodes.findIndex((n) => n.type === type && n.line === line);

/** The line to insert before to land after the part's whole scope, and the node that follows it. */
function afterPart(d: Doc, line: number): { at: number; next: Doc["nodes"][number] | undefined } | null {
  const i = indexOf(d, "part", line);
  if (i < 0) return null;
  const next = d.nodes[partScopeEnd(d.nodes, i)];
  return { at: next ? next.line : d.lines.length, next };
}

/** The line right after the separator's own: the next node's line (or the end of the book). */
function afterSeparator(d: Doc, line: number): { at: number; next: Doc["nodes"][number] | undefined } | null {
  const i = indexOf(d, "separator", line);
  if (i < 0) return null;
  const next = d.nodes[i + 1];
  return { at: next ? next.line : d.lines.length, next };
}

/** Insert `---` after the whole part (before a `---` that already follows, so two sit back to back). Null when `line` is not a part. */
export function insertSeparatorBelowPart(text: string, partLine: number): EditResult | null {
  const b = afterPart(load(text), partLine);
  if (!b) return null;
  return insertSeparator(text, b.at);
}

/** Insert `# Title` after the whole part. Null when `line` is not a part. */
export function insertPartBelowPart(text: string, title: string, partLine: number): EditResult | null {
  const b = afterPart(load(text), partLine);
  return b ? insertPart(text, title, b.at) : null;
}

/** Insert `---` right after the separator (blank-line padded). Null when `line` is not a separator. */
export function insertSeparatorBelowSeparator(text: string, sepLine: number): EditResult | null {
  const b = afterSeparator(load(text), sepLine);
  return b ? insertSeparator(text, b.at) : null;
}

/** Insert `# Title` right after the separator, before the section that follows it. Null when `line` is not a separator. */
export function insertPartBelowSeparator(text: string, title: string, sepLine: number): EditResult | null {
  const b = afterSeparator(load(text), sepLine);
  return b ? insertPart(text, title, b.at) : null;
}

/** Insert a plain stub as the first item after the separator (in the style of the item it goes before). Null when `line` is not a separator. */
export function addEntryBelowSeparator(text: string, title: string, sepLine: number): EditResult | null {
  const content = title.replace(/[\r\n]+/g, " ").trim();
  const d = load(text);
  const b = afterSeparator(d, sepLine);
  if (!b || !content) return null;
  const ref = b.next?.type === "entry" ? d.lines[b.next.line] : undefined;
  const line = `${ref === undefined ? "" : indentOf(ref)}${ref === undefined ? defaultBullet(d) : bulletOf(ref)} ${content}`;
  return insertLine(d, b.at, line, "entry");
}
