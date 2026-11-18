// Moving a `---` separator: one line, so it moves alone. Reuses insertSeparator's boundary
// rules and padding: remove the line (collapsing the blank it leaves), then insert it again.
import { blank, load, out, type Doc, type EditResult } from "./doc";
import { insertSeparator } from "./structural";

/** Where to put the separator: just before / after a top-level node, or the end of the file. */
export type SepTarget = { where: "before" | "after"; line: number } | { where: "end" };

/** Original-document line to insert before, or null if the target is not a top-level node. */
function boundaryOf(d: Doc, t: SepTarget): number | null {
  if (t.where === "end") return d.lines.length;
  const nodes = d.nodes;
  const i = nodes.findIndex((n) => n.line === t.line);
  if (i < 0) return null;
  if (t.where === "before") return t.line;
  return nodes[i + 1] ? nodes[i + 1].line : d.lines.length;
}

/** The text without the separator at `line`, plus how many lines went with it (1 or 2). */
function withoutLine(d: Doc, line: number): { lines: string[]; removed: number } {
  const lines = d.lines.slice();
  lines.splice(line, 1);
  let removed = 1;
  if (blank(lines[line - 1]) && blank(lines[line]) && line - 1 >= d.body) {
    lines.splice(line, 1);
    removed = 2;
  }
  return { lines, removed };
}

/**
 * Move the separator at `fromLine` to the target boundary. Null if the line is not a separator,
 * the target is not a real boundary (inside a nested list, a code fence, ...), the result would
 * put `---` on line 0 of a file without frontmatter, or nothing would change.
 */
export function moveSeparatorTo(text: string, fromLine: number, target: SepTarget): EditResult | null {
  const d = load(text);
  const node = d.nodes.find((n) => n.line === fromLine);
  if (!node || node.type !== "separator") return null;
  const before = boundaryOf(d, target);
  if (before === null || before === fromLine) return null;
  const { lines, removed } = withoutLine(d, fromLine);
  const at = before > fromLine ? before - removed : before;
  const rest = out(d, lines, 0).text;
  const res = insertSeparator(rest, at);
  if (!res || res.text === text) return null;
  if (res.text.split(/\r?\n/)[0].trim() === "---" && d.lines[0].trim() !== "---") return null;
  return res;
}

function step(text: string, line: number, dir: -1 | 1): EditResult | null {
  const nodes = load(text).nodes;
  const i = nodes.findIndex((n) => n.line === line);
  const neighbour = nodes[i + dir];
  if (i < 0 || !neighbour) return null;
  return moveSeparatorTo(text, line, { where: dir < 0 ? "before" : "after", line: neighbour.line });
}

/** Move the separator above the previous top-level node (an entry moves with its subtree). */
export const moveSeparatorUp = (text: string, line: number) => step(text, line, -1);

/** Move the separator below the next top-level node (an entry counts with its subtree). */
export const moveSeparatorDown = (text: string, line: number) => step(text, line, 1);
