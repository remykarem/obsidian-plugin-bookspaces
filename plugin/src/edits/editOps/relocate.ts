// Drag and drop: move an entry (with its subtree) to a drop target, or insert a new entry there.
// Both share `slotAt`, which resolves a target to an insertion line index, indent and bullet.
import { parseBookspace, type Entry } from "../../core/parser";
import { bulletOf, clean, indentOf, load, type Doc, type EditResult } from "./doc";
import { defaultBullet, detectUnit, reindent } from "./indentation";
import { endLine, findPart, locate } from "./locate";
import { insertLine } from "./padding";

export type DropTarget =
  | { where: "before" | "after" | "child"; line: number }
  | { where: "end" };

interface Slot {
  idx: number; // line index in the ORIGINAL document to insert before
  indent: string;
  bullet: string;
}

const PLACEHOLDER = "- \u0000relocate";

/** First entry under a part heading (same style as the entry already there), or an empty part. */
function partSlot(d: Doc, line: number): Slot | null {
  const p = findPart(d.nodes, line);
  if (!p) return null;
  const ref = p.group[0];
  if (!ref) return { idx: line + 1, indent: "", bullet: defaultBullet(d) };
  const l = d.lines[ref.line];
  return { idx: ref.line, indent: indentOf(l), bullet: bulletOf(l) };
}

/** Last child of an entry: after its subtree, at its children's indent (or one unit deeper). */
function childSlot(d: Doc, e: Entry): Slot {
  const last = e.children[e.children.length - 1];
  const own = d.lines[e.line];
  const indent = last ? indentOf(d.lines[last.line]) : indentOf(own) + detectUnit(d);
  return { idx: endLine(e) + 1, indent, bullet: bulletOf(last ? d.lines[last.line] : own) };
}

/** Resolve a drop target; `ban` is the source block, which a target may not lie inside. */
function slotAt(d: Doc, t: DropTarget, ban?: [number, number]): Slot | null {
  if (t.where === "end") return { idx: d.lines.length, indent: "", bullet: defaultBullet(d) };
  if (t.where === "child") {
    const p = partSlot(d, t.line);
    if (p) return p;
  }
  const loc = locate(d.nodes, t.line);
  if (!loc || (ban && t.line >= ban[0] && t.line <= ban[1])) return null;
  const e = loc.entry;
  if (t.where === "child") return childSlot(d, e);
  const own = d.lines[e.line];
  const idx = t.where === "before" ? e.line : endLine(e) + 1;
  return { idx, indent: indentOf(own), bullet: bulletOf(own) };
}

/**
 * Move the entry at `fromLine` with its whole subtree to the drop target, re-indenting the
 * block by the exact delta. Null for invalid sources/targets (including dropping into itself)
 * and for moves that would leave the text unchanged.
 */
export function moveEntryTo(text: string, fromLine: number, target: DropTarget): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, fromLine);
  if (!loc) return null;
  const end = endLine(loc.entry);
  const slot = slotAt(d, target, [fromLine, end]);
  if (!slot) return null;
  const size = end - fromLine + 1;
  const block = reindent(d.lines, fromLine, end, indentOf(d.lines[fromLine]), slot.indent);
  const rest = d.lines.slice(0, fromLine).concat(d.lines.slice(end + 1));
  const rd: Doc = { ...d, lines: rest, nodes: parseBookspace(rest.join(d.eol)).nodes };
  const res = insertLine(rd, slot.idx > end ? slot.idx - size : slot.idx, PLACEHOLDER, "entry");
  const lines = res.text.split(d.eol);
  lines.splice(res.line, 1, ...block);
  // A `---` left on line 0 would be read as frontmatter and swallow the list below it.
  if (lines[0].trim() === "---" && d.lines[0].trim() !== "---") return null;
  const next = lines.join(d.eol);
  return next === text ? null : { text: next, line: res.line };
}

/** Insert a new entry (`linkText`, else the plain `title`) at the drop target. */
export function insertEntryAt(
  text: string,
  linkText: string,
  title: string,
  target: DropTarget,
): EditResult | null {
  const content = clean(linkText) || clean(title);
  if (!content) return null;
  const d = load(text);
  const slot = slotAt(d, target);
  if (!slot) return null;
  return insertLine(d, slot.idx, `${slot.indent}${slot.bullet} ${content}`, "entry");
}
