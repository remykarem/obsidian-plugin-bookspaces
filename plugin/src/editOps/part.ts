// Moving a whole part: its `# heading` plus everything up to the next part heading (entries,
// subtrees, comments, trailing separators). Blocks are reordered; the blank lines after each
// block stay in their slot, so padding stays as the file already has it.
import { blank, load, out, type Doc, type EditResult } from "./doc";

/** Before another part heading, or the end of the book. */
export type PartTarget = { where: "before"; line: number } | { where: "end" };

interface Slot {
  content: string[];
  gap: string[]; // blank lines that follow the content
}

function split(lines: string[]): Slot {
  let n = lines.length;
  while (n > 0 && blank(lines[n - 1])) n--;
  return { content: lines.slice(0, n), gap: lines.slice(n) };
}

/** Everything before the first part, then one slot per part. */
function slots(d: Doc, starts: number[]): Slot[] {
  const cuts = [0, ...starts, d.lines.length];
  return cuts.slice(0, -1).map((c, i) => split(d.lines.slice(c, cuts[i + 1])));
}

function reorder(d: Doc, starts: number[], from: number, to: number): EditResult | null {
  const all = slots(d, starts); // all[0] is the preamble, all[i + 1] is part i
  const contents = all.map((s) => s.content);
  const [moved] = contents.splice(from + 1, 1);
  contents.splice(to + 1, 0, moved);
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
 * Move the part at `fromLine` (with its whole block) before the part at `target.line`, or to
 * the end of the book. Null if the source or target is not a part heading, the move would
 * change nothing, or `---` would land on line 0 of a file without frontmatter.
 */
export function movePartTo(text: string, fromLine: number, target: PartTarget): EditResult | null {
  const d = load(text);
  const starts = d.nodes.filter((n) => n.type === "part").map((n) => n.line);
  const from = starts.indexOf(fromLine);
  if (from < 0) return null;
  const to = target.where === "end" ? starts.length : starts.indexOf(target.line);
  if (to < 0 || to === from || to === from + 1) return null;
  const res = reorder(d, starts, from, to > from ? to - 1 : to);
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

/** Swap the part with the part above it. Null for the first part. */
export const movePartUp = (text: string, line: number) => step(text, line, -1);

/** Swap the part with the part below it. Null for the last part. */
export const movePartDown = (text: string, line: number) => step(text, line, 1);
