// Remove operations: removeEntry and removeStructural.
import { blank, indentOf, load, out, type EditResult } from "./doc";
import { endLine, locate } from "./locate";
import { reindent } from "./indentation";

/**
 * Delete the entry's own line. Its direct children (with their subtrees) are outdented to the
 * entry's indent, taking its place in order. No other line changes.
 */
export function removeEntry(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc) return null;
  const e = loc.entry;
  const to = indentOf(d.lines[e.line]);
  const lines = d.lines.slice(0, e.line);
  let cursor = e.line + 1;
  for (const c of e.children) {
    const c1 = endLine(c);
    lines.push(...d.lines.slice(cursor, c.line)); // lines between children, untouched
    lines.push(...reindent(d.lines, c.line, c1, indentOf(d.lines[c.line]), to));
    cursor = c1 + 1;
  }
  lines.push(...d.lines.slice(cursor));
  return out(d, lines, e.line);
}

/**
 * Delete a top-level separator (`---`) or part heading line. Entries are never touched: after
 * removing a part or a separator, the entries that followed it simply join whatever now precedes
 * them (the previous part, if no separator lies between). If the removal would leave
 * two blank lines in a row, one of them is dropped too.
 */
export function removeStructural(text: string, line: number): EditResult | null {
  const d = load(text);
  const node = d.nodes.find((n) => n.line === line);
  if (!node || node.type === "entry") return null;
  const lines = d.lines.slice();
  lines.splice(line, 1);
  if (blank(lines[line - 1]) && blank(lines[line]) && line - 1 >= d.body) lines.splice(line, 1);
  // Removing a heading can leave a `---` as the very first line, which would then be read as
  // frontmatter and swallow the list below it.
  if (lines[0]?.trim() === "---" && d.lines[0]?.trim() !== "---") return null;
  return out(d, lines, Math.min(line, Math.max(0, lines.length - 1)));
}
