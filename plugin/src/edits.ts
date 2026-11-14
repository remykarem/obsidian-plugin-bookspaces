// Pure text-edit layer for SYLLABUS.md (see SPEC.md sections 3, 4, 6).
// No Obsidian imports, no Node APIs. Every function takes the full file text and returns the
// new text (plus the new 0-based line of the affected entry), or null when the edit is a no-op
// or not applicable. Targets are identified by the 0-based `line` the parser reports.
//
// Write-safety conventions:
// - Only the lines that must change are touched. Lines are split on \n or \r\n and rejoined
//   with the file's own line ending (CRLF if the file contains any CRLF, else LF). A file with
//   mixed endings is normalised to the dominant detection; that is the only reformatting risk.
// - The trailing newline (or lack of one) is preserved: the final element of the line array is
//   the text after the last newline, and is never touched.
// - Indent unit is inferred from the first nested item (2 spaces, 4 spaces or tab); a new
//   nesting level in a file with no nesting yet uses 2 spaces. Bullets are kept per line.
// - Moved subtrees are re-indented by exact prefix replacement, so relative structure survives.

import { parseSyllabus, type Entry, type Node, type Part } from "./parser";

export interface EditResult {
  text: string;
  /** New 0-based line of the affected entry (or inserted line). */
  line: number;
}

// ------------------------------------------------------------------ helpers

const ITEM = /^([ \t]*)([-*+])([ \t]+)(.*)$/;
const SEP = /^-{3,}\s*$/;
const PART = /^#[ \t]+/;

interface Doc {
  lines: string[];
  eol: string;
  body: number; // first line after frontmatter
  nodes: Node[];
}

function load(text: string): Doc {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  let body = 0;
  if (lines[0]?.replace(/^﻿/, "").trim() === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        body = i + 1;
        break;
      }
    }
  }
  return { lines, eol, body, nodes: parseSyllabus(text).nodes };
}

const out = (d: Doc, lines: string[], line: number): EditResult => ({
  text: lines.join(d.eol),
  line,
});

const blank = (s: string | undefined) => s === undefined || s.trim() === "";
const indentOf = (s: string) => /^[ \t]*/.exec(s)![0];
const bulletOf = (s: string) => ITEM.exec(s)?.[2] ?? "-";

function endLine(e: Entry): number {
  return e.children.length ? endLine(e.children[e.children.length - 1]) : e.line;
}

interface Loc {
  entry: Entry;
  siblings: Entry[];
  index: number;
  parent: Entry | null;
}

function search(list: Entry[], parent: Entry | null, line: number): Loc | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].line === line) return { entry: list[i], siblings: list, index: i, parent };
    const r = search(list[i].children, list[i], line);
    if (r) return r;
  }
  return null;
}

/** Top-level entries form sibling groups: runs not interrupted by a part or separator. */
function locate(nodes: Node[], line: number): Loc | null {
  let run: Entry[] = [];
  const flush = () => {
    const r = search(run, null, line);
    run = [];
    return r;
  };
  for (const n of nodes) {
    if (n.type === "entry") run.push(n);
    else {
      const r = flush();
      if (r) return r;
    }
  }
  return flush();
}

function findPart(nodes: Node[], line: number): { part: Part; group: Entry[] } | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.type === "part" && n.line === line) {
      const group: Entry[] = [];
      for (let j = i + 1; j < nodes.length && nodes[j].type === "entry"; j++) {
        group.push(nodes[j] as Entry);
      }
      return { part: n, group };
    }
  }
  return null;
}

/** Indent unit: taken from the first nested item in document order; default two spaces. */
function detectUnit(d: Doc): string {
  let unit: string | null = null;
  const visit = (e: Entry) => {
    if (unit !== null) return;
    if (e.children.length) {
      const pi = indentOf(d.lines[e.line]);
      const ci = indentOf(d.lines[e.children[0].line]);
      if (ci.startsWith(pi) && ci.length > pi.length) {
        unit = ci.slice(pi.length);
        return;
      }
    }
    e.children.forEach(visit);
  };
  for (const n of d.nodes) if (n.type === "entry") visit(n);
  return unit ?? "  ";
}

function defaultBullet(d: Doc): string {
  for (const n of d.nodes) if (n.type === "entry") return bulletOf(d.lines[n.line]);
  return "-";
}

/** Replace `from` with `to` as the leading indent of every non-blank line in the range. */
function reindent(lines: string[], a: number, b: number, from: string, to: string): string[] {
  const res: string[] = [];
  for (let k = a; k <= b; k++) {
    const l = lines[k];
    res.push(!blank(l) && l.startsWith(from) ? to + l.slice(from.length) : l);
  }
  return res;
}

function width(ws: string): number {
  let w = 0;
  for (const ch of ws) w += ch === "\t" ? 4 : 1;
  return w;
}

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

function endIndex(d: Doc): number {
  // Index just after the last non-blank line, i.e. where end-of-file appends go.
  let i = d.lines.length - 1;
  while (i >= 0 && blank(d.lines[i])) i--;
  return i + 1;
}

/** Insert one structural/entry line at idx with blank lines consistent with its neighbours. */
function insertLine(
  d: Doc,
  idx: number,
  newLine: string,
  kind: "entry" | "part" | "separator",
): EditResult {
  const bodyEnd = d.lines.length - (d.lines[d.lines.length - 1] === "" ? 1 : 0);
  if (idx >= bodyEnd) idx = endIndex(d);
  const prev = idx > 0 ? d.lines[idx - 1] : undefined;
  const next = d.lines[idx];
  const prevItem = prev !== undefined && ITEM.test(prev);
  const prevIsPart = prev !== undefined && PART.test(prev);
  const tight = partsTight(d);
  const nextBlank = blank(next);

  let blankBefore = false;
  let blankAfter = false;
  if (prev !== undefined && !blank(prev)) {
    if (kind === "entry") {
      if (prevIsPart) blankBefore = !tight;
      else if (SEP.test(prev) || idx === d.body) blankBefore = true;
    } else {
      blankBefore = true;
    }
  }
  if (!nextBlank) {
    if (kind === "entry") {
      blankAfter = !prevItem && (PART.test(next) || SEP.test(next));
    } else if (kind === "separator") blankAfter = true;
    else blankAfter = !(ITEM.test(next) && tight);
  }
  const ins: string[] = [];
  if (blankBefore) ins.push("");
  ins.push(newLine);
  if (blankAfter) ins.push("");
  const lines = d.lines.slice(0, idx).concat(ins, d.lines.slice(idx));
  return out(d, lines, idx + (blankBefore ? 1 : 0));
}

function clean(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}

// -------------------------------------------------------------- move/indent

function swapSiblings(d: Doc, a: Entry, b: Entry, moved: "a" | "b"): EditResult {
  const a0 = a.line;
  const a1 = endLine(a);
  const b0 = b.line;
  const b1 = endLine(b);
  const ia = indentOf(d.lines[a0]);
  const ib = indentOf(d.lines[b0]);
  const blockA = reindent(d.lines, a0, a1, ia, ib);
  const blockB = reindent(d.lines, b0, b1, ib, ia);
  const gap = d.lines.slice(a1 + 1, b0);
  const lines = d.lines
    .slice(0, a0)
    .concat(blockB, gap, blockA, d.lines.slice(b1 + 1));
  return out(d, lines, moved === "b" ? a0 : a0 + (b1 - a1));
}

/** Swap an entry (with its subtree) with the previous sibling. Null at the first position. */
export function moveUp(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === 0) return null;
  return swapSiblings(d, loc.siblings[loc.index - 1], loc.entry, "b");
}

/** Swap an entry (with its subtree) with the next sibling. Null at the last position. */
export function moveDown(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === loc.siblings.length - 1) return null;
  return swapSiblings(d, loc.entry, loc.siblings[loc.index + 1], "a");
}

/**
 * Make the entry the last child of its previous sibling. The subtree moves to directly after
 * that sibling's subtree (comment/blank lines between them end up after the moved block) and
 * is re-indented one level. Null if there is no previous sibling.
 */
export function indent(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.index === 0) return null;
  const p = loc.siblings[loc.index - 1];
  const e = loc.entry;
  const e0 = e.line;
  const e1 = endLine(e);
  const p1 = endLine(p);
  const from = indentOf(d.lines[e0]);
  const to = p.children.length
    ? indentOf(d.lines[p.children[p.children.length - 1].line])
    : indentOf(d.lines[p.line]) + detectUnit(d);
  const block = reindent(d.lines, e0, e1, from, to);
  const gap = d.lines.slice(p1 + 1, e0);
  const lines = d.lines.slice(0, p1 + 1).concat(block, gap, d.lines.slice(e1 + 1));
  return out(d, lines, p1 + 1);
}

/**
 * Move an entry out one level so it follows its parent. Standard outliner behaviour: the
 * entry's later siblings stay where they are in the text and therefore become its children
 * (after its existing children). Only the entry's own subtree is re-indented, except that a
 * later sibling deeper than the entry's first child is aligned to it so it cannot be captured
 * by that child. Null if the entry is top-level.
 */
export function outdent(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || !loc.parent) return null;
  const e = loc.entry;
  const from = indentOf(d.lines[e.line]);
  const to = indentOf(d.lines[loc.parent.line]);
  const lines = d.lines.slice();
  const e1 = endLine(e);
  lines.splice(e.line, e1 - e.line + 1, ...reindent(d.lines, e.line, e1, from, to));
  if (e.children.length) {
    const c1 = indentOf(lines[e.children[0].line]);
    for (const s of loc.siblings.slice(loc.index + 1)) {
      const si = indentOf(lines[s.line]);
      if (width(si) > width(c1)) {
        const s1 = endLine(s);
        lines.splice(s.line, s1 - s.line + 1, ...reindent(lines, s.line, s1, si, c1));
      }
    }
  }
  return out(d, lines, e.line);
}

// ------------------------------------------------------------------- adding

export type AddWhere = "child" | "sibling-after";

function stubLine(indent: string, bullet: string, content: string): string {
  return `${indent}${bullet} ${content}`;
}

type Target = Entry | { type: "part"; group: Entry[]; line: number } | null;

/** Append (or prepend) `content` as a child of an entry, part, or the file (null). */
function insertUnder(
  d: Doc,
  target: Target,
  content: string,
  pos: "first" | "last",
): EditResult {
  const unit = detectUnit(d);
  if (target && target.type === "entry") {
    const kids = target.children;
    const ref = kids.length ? (pos === "first" ? kids[0] : kids[kids.length - 1]) : null;
    const ind = ref ? indentOf(d.lines[ref.line]) : indentOf(d.lines[target.line]) + unit;
    const bul = ref ? bulletOf(d.lines[ref.line]) : bulletOf(d.lines[target.line]);
    const idx = pos === "first" || !kids.length ? target.line + 1 : endLine(target) + 1;
    return insertLine(d, idx, stubLine(ind, bul, content), "entry");
  }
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

/** For the file-level (no part) case: the leading run of top-level entries. */
function topLevelFrom(nodes: Node[]): Entry[] {
  const g: Entry[] = [];
  for (const n of nodes) {
    if (n.type !== "entry") break;
    g.push(n);
  }
  return g;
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
  if (part) return insertUnder(d, { type: "part", group: part.group, line: part.part.line }, t, "first");
  const loc = locate(d.nodes, targetLine);
  if (!loc) return null;
  if (where === "child") return insertUnder(d, loc.entry, t, "last");
  const e = loc.entry;
  return insertLine(
    d,
    endLine(e) + 1,
    stubLine(indentOf(d.lines[e.line]), bulletOf(d.lines[e.line]), t),
    "entry",
  );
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
  position: "first" | "last" = "last",
): EditResult | null {
  const content = clean(linkText) || clean(title);
  if (!content) return null;
  const d = load(text);
  if (parentLine === null) return insertUnder(d, null, content, position);
  const part = findPart(d.nodes, parentLine);
  if (part) {
    return insertUnder(d, { type: "part", group: part.group, line: part.part.line }, content, position);
  }
  const loc = locate(d.nodes, parentLine);
  if (!loc) return null;
  return insertUnder(d, loc.entry, content, position);
}

// ------------------------------------------------------------- stub / link

function replaceContent(d: Doc, line: number, content: string): EditResult | null {
  const m = ITEM.exec(d.lines[line]);
  if (!m) return null;
  const next = `${m[1]}${m[2]}${m[3]}${content}`;
  if (next === d.lines[line]) return null;
  const lines = d.lines.slice();
  lines[line] = next;
  return out(d, lines, line);
}

/** Turn a link entry into a plain `- Title` stub (display title). Null if already a stub. */
export function makeStub(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.entry.target === null) return null;
  return replaceContent(d, line, loc.entry.title);
}

/** Replace the entry's content with `linkText` (e.g. `[[Note]]`), keeping indent and bullet. */
export function linkEntry(text: string, line: number, linkText: string): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  const c = clean(linkText);
  if (!loc || !c) return null;
  return replaceContent(d, line, c);
}

// ------------------------------------------------------------------ remove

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

// -------------------------------------------------------- separators/parts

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
  if (res && kind === "separator" && d.lines[0]?.trim() !== "---" && res.text.split(/\r?\n/)[0].trim() === "---") {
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
  return insertStructural(text, beforeLine, `# ${t}`, "part");
}

// ------------------------------------------------------ remove separator/part

/**
 * Delete a top-level separator (`---`) or part heading line. Entries are never touched: after
 * removing a part, its entries simply belong to the previous part. If the removal would leave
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
