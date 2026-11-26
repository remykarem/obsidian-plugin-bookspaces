// Adding entries: addEntry and placeEntry.
import type { Entry, Node } from "../../core/parser";
import { bulletOf, clean, indentOf, load, type Doc, type EditResult } from "./doc";
import { endLine, findPart, locate } from "./locate";
import { defaultBullet, detectUnit } from "./indentation";
import { insertLine } from "./padding";

export type AddWhere = "child" | "sibling-after";

const stubLine = (indent: string, bullet: string, content: string): string =>
  `${indent}${bullet} ${content}`;

type PartTarget = { type: "part"; group: Entry[]; line: number };
type Target = Entry | PartTarget | null;
type Pos = "first" | "last";

/** For the file-level (no part) case: the leading run of top-level entries. */
function topLevelFrom(nodes: Node[]): Entry[] {
  const g: Entry[] = [];
  for (const n of nodes) {
    if (n.type !== "entry") break;
    g.push(n);
  }
  return g;
}

function insertUnderEntry(d: Doc, target: Entry, content: string, pos: Pos): EditResult {
  const kids = target.children;
  const ref = kids.length ? (pos === "first" ? kids[0] : kids[kids.length - 1]) : null;
  const ind = ref ? indentOf(d.lines[ref.line]) : indentOf(d.lines[target.line]) + detectUnit(d);
  const bul = ref ? bulletOf(d.lines[ref.line]) : bulletOf(d.lines[target.line]);
  const idx = pos === "first" || !kids.length ? target.line + 1 : endLine(target) + 1;
  return insertLine(d, idx, stubLine(ind, bul, content), "entry");
}

/** Insert into a part (target) or the file (null); the "no sibling to copy style from" tail. */
function insertUnderFile(d: Doc, target: PartTarget | null, content: string, pos: Pos): EditResult {
  const group = target ? target.group : topLevelFrom(d.nodes);
  if (group.length) {
    const ref = group[0];
    const ind = indentOf(d.lines[ref.line]);
    const bul = bulletOf(d.lines[ref.line]);
    if (pos === "first" && (target || d.nodes[0] === ref)) {
      return insertLine(d, ref.line, stubLine(ind, bul, content), "entry");
    }
    if (target) {
      const last = group[group.length - 1];
      return insertLine(d, endLine(last) + 1, stubLine(ind, bul, content), "entry");
    }
  }
  const bul = defaultBullet(d);
  if (target) return insertLine(d, target.line + 1, stubLine("", bul, content), "entry");
  const first = d.nodes[0];
  const idx = pos === "first" && first ? first.line : d.lines.length;
  return insertLine(d, idx, stubLine("", bul, content), "entry");
}

/** Append (or prepend) `content` as a child of an entry, part, or the file (null). */
function insertUnder(d: Doc, target: Target, content: string, pos: Pos): EditResult {
  if (target && target.type === "entry") return insertUnderEntry(d, target, content, pos);
  return insertUnderFile(d, target, content, pos);
}

function insertIntoPart(d: Doc, part: NonNullable<ReturnType<typeof findPart>>, content: string, pos: Pos): EditResult {
  return insertUnder(d, { type: "part", group: part.group, line: part.part.line }, content, pos);
}

/**
 * Insert a plain stub `- Title` relative to the target.
 * - entry + "child": last child of the entry (indent one unit deeper if it has none).
 * - entry + "sibling-after": directly after the entry's subtree, same indent.
 * - part (either `where`): first entry of that part, right after the title.
 * - null target: end of file as a top-level entry.
 * A separator target is not valid and returns null.
 */
export function addEntry(
  text: string,
  title: string,
  targetLine: number | null,
  where: AddWhere,
): EditResult | null {
  const t = clean(title);
  if (!t) return null;
  const d = load(text);
  if (targetLine === null) return insertUnder(d, null, t, "last");
  const part = findPart(d.nodes, targetLine);
  if (part) return insertIntoPart(d, part, t, "first");
  const loc = locate(d.nodes, targetLine);
  if (!loc) return null;
  if (where === "child") return insertUnder(d, loc.entry, t, "last");
  const e = loc.entry;
  const line = stubLine(indentOf(d.lines[e.line]), bulletOf(d.lines[e.line]), t);
  return insertLine(d, endLine(e) + 1, line, "entry");
}

/**
 * Append an entry for an Unsorted page. `parentLine` is an entry (becomes a child), a part
 * (becomes an entry of that part) or null (top level, in the leading run before the first part
 * for "first", at the end of the file for "last"). The content is `linkText`; if that is empty
 * the plain title is used (a stub).
 */
export function placeEntry(
  text: string,
  linkText: string,
  title: string,
  parentLine: number | null,
  position: Pos = "last",
): EditResult | null {
  const content = clean(linkText) || clean(title);
  if (!content) return null;
  const d = load(text);
  if (parentLine === null) return insertUnder(d, null, content, position);
  const part = findPart(d.nodes, parentLine);
  if (part) return insertIntoPart(d, part, content, position);
  const loc = locate(d.nodes, parentLine);
  if (!loc) return null;
  return insertUnder(d, loc.entry, content, position);
}

/**
 * Insert `contents` (each the text after the bullet, e.g. a link) as siblings directly after the
 * subtree of the entry at `targetLine`: same indent and bullet, in the given order, before any
 * following separator. Null when `targetLine` is not an entry or nothing usable is given.
 */
export function addSiblingsAfter(text: string, targetLine: number, contents: string[]): EditResult | null {
  const items = contents.map(clean).filter(Boolean);
  if (!items.length) return null;
  let current = text;
  // Each goes right after the same entry, so inserting last-first leaves them in order.
  for (const content of [...items].reverse()) {
    const d = load(current);
    const loc = locate(d.nodes, targetLine);
    if (!loc) return null;
    const e = loc.entry;
    const line = stubLine(indentOf(d.lines[e.line]), bulletOf(d.lines[e.line]), content);
    current = insertLine(d, endLine(e) + 1, line, "entry").text;
  }
  return { text: current, line: targetLine + 1 };
}
