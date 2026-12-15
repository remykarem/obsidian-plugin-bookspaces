// Inserting separators and parts.
import type { Node } from "../../core/parser";
import { clean, load, partMark, type Doc, type EditResult } from "./doc";
import { insertLine } from "./padding";
import { endLine } from "./locate";

function insertStructural(
  text: string,
  beforeLine: number,
  content: string,
  kind: "part" | "separator",
): EditResult | null {
  const d = load(text);
  if (beforeLine < d.body || beforeLine < 0) return null;
  // Only allow a real boundary: the line of a top-level part, separator or entry, or the end
  // of the file. Never inside a code fence or comment, and never between a parent and its child.
  const end = d.lines.length - (d.lines[d.lines.length - 1] === "" ? 1 : 0);
  const boundaries = new Set(d.nodes.map((n) => n.line));
  if (beforeLine < end && !boundaries.has(beforeLine)) return null;
  const res = insertLine(d, beforeLine, content, kind);
  // A `---` on the very first line of a file without frontmatter would be read as frontmatter,
  // swallowing the content up to the next `---`.
  if (kind === "separator" && d.lines[0]?.trim() !== "---" && res.text.split(/\r?\n/)[0].trim() === "---") {
    return null;
  }
  return res;
}

/** Insert `---` before `beforeLine` (or at end of file), blank-line padded. */
export function insertSeparator(text: string, beforeLine: number): EditResult | null {
  return insertStructural(text, beforeLine, "---", "separator");
}

/** Insert `# Title` before `beforeLine` (or at end of file), blank-line padded. */
export function insertPart(text: string, title: string, beforeLine: number): EditResult | null {
  const t = clean(title);
  if (!t) return null;
  return insertStructural(text, beforeLine, `${partMark(load(text))} ${t}`, "part");
}

/**
 * The line to insert before to land after the whole subtree of the top-level entry containing `line`
 * (a nested line resolves to its top-level ancestor, so a list is never cut in two), and what follows.
 */
export function belowBoundary(d: Doc, line: number): { at: number; next: Node | undefined } | null {
  const i = d.nodes.findIndex((n) => n.type === "entry" && n.line <= line && line <= endLine(n));
  if (i < 0) return null;
  const next = d.nodes[i + 1];
  return { at: next ? next.line : d.lines.length, next };
}

/**
 * Insert `---` after the whole subtree of the top-level entry at `entryLine`, or of the top-level
 * ancestor of a nested one. Null for a non-entry. A `---` that already follows is no obstacle: the new one is added in front of it.
 */
export function insertSeparatorBelow(text: string, entryLine: number): EditResult | null {
  const b = belowBoundary(load(text), entryLine);
  if (!b) return null;
  return insertSeparator(text, b.at);
}

/** Insert `# Title` after the whole subtree of the entry's top-level ancestor (or itself). */
export function insertPartBelow(text: string, title: string, entryLine: number): EditResult | null {
  const b = belowBoundary(load(text), entryLine);
  return b ? insertPart(text, title, b.at) : null;
}

/** Insert `---` at the end of the book. */
export const appendSeparator = (text: string): EditResult | null => insertSeparator(text, Number.MAX_SAFE_INTEGER);

/** Insert `# Title` at the end of the book. */
export const appendPart = (text: string, title: string): EditResult | null =>
  insertPart(text, title, Number.MAX_SAFE_INTEGER);
