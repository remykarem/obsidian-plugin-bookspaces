// A whole Part block going to another BOOKSPACE.md: appended at the end of one, removed from the other.
// Pure text edits; the flow around them is src/panel/menus/moveToBookspace.ts.
import { partBlock } from "../../core/movePart";
import { blank, load, out, partMark, type EditResult } from "./doc";

/**
 * Append the block (heading and its lines) at the end of the book, after one blank line, in the book's own
 * heading style (`#` or `##`). The file keeps its line endings and ends with one newline. Null for an empty block.
 */
export function appendPartBlock(text: string, block: string[]): EditResult | null {
  if (!block.length) return null;
  const d = load(text);
  let end = d.lines.length;
  while (end > 0 && blank(d.lines[end - 1])) end--;
  const head = d.lines.slice(0, end);
  const mine = [block[0].replace(/^#{1,2}/, partMark(d)), ...block.slice(1)];
  const lines = [...head, ...(head.length && !blank(head[head.length - 1]) ? [""] : []), ...mine, ""];
  return out(d, lines, lines.length - 1 - mine.length);
}

/**
 * Remove the Part at `line` with its block, only if the block is exactly `expected`. The blank lines around
 * it collapse to one. Null when the text there changed, or when the removal would leave a `---` as line 0
 * of a file with no frontmatter (it would then be read as frontmatter).
 */
export function removePartBlock(text: string, line: number, expected: string[]): EditResult | null {
  const block = partBlock(text, line);
  if (!block || block.lines.length !== expected.length || block.lines.some((l, i) => l !== expected[i])) return null;
  const d = load(text);
  const lines = d.lines.slice();
  lines.splice(block.start, block.end - block.start);
  const at = block.start;
  if (at <= d.body) while (blank(lines[at]) && at < lines.length - 1) lines.splice(at, 1);
  else if (blank(lines[at - 1]) && blank(lines[at])) lines.splice(at, 1);
  if (lines[0]?.trim() === "---" && d.lines[0]?.trim() !== "---") return null;
  return out(d, lines, Math.min(at, Math.max(0, lines.length - 1)));
}
