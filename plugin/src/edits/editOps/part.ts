// Moving a whole part: its `# heading` plus the entries it owns, up to but not including the
// first `---` separator or the next part heading (SPEC.md section 3). Separators and the
// entries after them stay where they are. Blocks are reordered; the blank lines after each
// block stay in their slot, so padding stays as the file already has it.
import { partScopeEnd } from "../../core/partScope";
import { blank, load, out, type Doc, type EditResult } from "./doc";

/** Before another part heading, or the end of the book. */
export type PartTarget = { where: "before"; line: number } | { where: "end" };

interface Slot {
  start: number; // first line of the slot in the original document
  content: string[];
  gap: string[]; // blank lines that follow the content
}

function split(start: number, lines: string[]): Slot {
  let n = lines.length;
  while (n > 0 && blank(lines[n - 1])) n--;
  return { start, content: lines.slice(0, n), gap: lines.slice(n) };
}

/** First line after the part's own block: its first separator, the next part, or the end. */
function blockEnd(d: Doc, partIndex: number): number {
  const end = partScopeEnd(d.nodes, partIndex);
  return d.nodes[end] ? d.nodes[end].line : d.lines.length;
}

/** The document cut before every part heading and after the moved block (line 0 starts the first slot). */
function slots(d: Doc, fromEnd: number): Slot[] {
  const parts = d.nodes.filter((n) => n.type === "part").map((n) => n.line);
  const cuts = [...new Set([0, ...parts, fromEnd, d.lines.length])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((c, i) => split(c, d.lines.slice(c, cuts[i + 1])));
}

/** Contents reordered, each slot's gap kept in its position. Null if `---` would land on line 0. */
function reorder(d: Doc, all: Slot[], from: number, to: number): EditResult | null {
  const contents = all.map((s) => s.content);
  const [moved] = contents.splice(from, 1);
  contents.splice(to, 0, moved);
  const lines: string[] = [];
  let line = 0;
  contents.forEach((c, i) => {
    if (c === moved) line = lines.length;
    lines.push(...c, ...all[i].gap);
  });
  if (lines[0]?.trim() === "---" && d.lines[0].trim() !== "---") return null;
  return out(d, lines, line);
}

/**
 * Move the part at `fromLine` (heading and its own entries) before the part at `target.line`,
 * or to the end of the book. Null if the source or target is not a part heading, the move would
 * change nothing, or `---` would land on line 0 of a file without frontmatter.
 */
export function movePartTo(text: string, fromLine: number, target: PartTarget): EditResult | null {
  const d = load(text);
  const fromIndex = d.nodes.findIndex((n) => n.type === "part" && n.line === fromLine);
  if (fromIndex < 0) return null;
  const all = slots(d, blockEnd(d, fromIndex));
  const from = all.findIndex((s) => s.start === fromLine);
  const at = target.where === "end" ? all.length : all.findIndex((s) => s.start === target.line);
  const targetIsPart = target.where === "end" || d.nodes.some((n) => n.type === "part" && n.line === target.line);
  if (at < 0 || !targetIsPart || at === from) return null;
  const res = reorder(d, all, from, at > from ? at - 1 : at);
  return !res || res.text === text ? null : res;
}

function step(text: string, line: number, dir: -1 | 1): EditResult | null {
  const starts = load(text).nodes.filter((n) => n.type === "part").map((n) => n.line);
  const i = starts.indexOf(line);
  if (i < 0) return null;
  if (dir < 0) return i === 0 ? null : movePartTo(text, line, { where: "before", line: starts[i - 1] });
  const after = starts[i + 2];
  return i + 1 >= starts.length ? null : movePartTo(text, line, after === undefined ? { where: "end" } : { where: "before", line: after });
}

/** Swap the part with the part above it (its own block lands before that part's heading). Null for the first part. */
export const movePartUp = (text: string, line: number) => step(text, line, -1);

/** Move the part below the next part's own block. Null for the last part. */
export const movePartDown = (text: string, line: number) => step(text, line, 1);
