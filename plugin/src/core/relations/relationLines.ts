// Reads a page into the pieces the relation extractor needs: paragraph lines, headings and lists (as trees by indent).
// What must never yield relations is dropped first: the frontmatter, fenced code, comments (`%% %%`, `<!-- -->`), math
// blocks, quotes and callouts (lines starting with `>`), tables and rules. Each of them ends a list and separates a lead-in
// from what follows. Pure; the fence and frontmatter rules are the term marks' (`core/pageMentions`, `core/termSkip`).

import { fencedRanges } from "../pageMentions";
import { frontmatterEnd } from "../termSkip";

export interface ListItem {
  /** The text after the marker (a task box included), trimmed. */
  text: string;
  /** 0-based line. */
  line: number;
  /** Indent width, a tab counting to the next multiple of 4. */
  width: number;
  children: ListItem[];
}

export type Piece =
  | { kind: "para"; text: string; line: number }
  | { kind: "heading"; text: string; line: number }
  | { kind: "list"; items: ListItem[] }
  /** An example callout (`[!example]`, `[!eg]`, `[!examples]`): its title and its body read as pieces (lines are the page's). */
  | { kind: "callout"; title: string; line: number; body: Piece[] }
  | { kind: "reset" };

const HEADING = /^ {0,3}#{1,6}[ \t]+(.*)$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*))?$/;
const QUOTE = /^ {0,3}>/;
const QUOTE_LINE = /^[ \t]*>/;
const CALLOUT = /^[ \t]*>[ \t]*\[!([^\]\s]+)\][+-]?[ \t]*(.*)$/;
const EXAMPLE_TYPES = new Set(["example", "examples", "eg"]);
const TAGS_ONLY = /^\s*#[\p{L}\p{N}_/-]+(?:\s+#[\p{L}\p{N}_/-]+)*\s*$/u;
const TABLE = /^[ \t]*\|/;

/** The indent width of `ws`. */
export function indentWidth(ws: string): number {
  let w = 0;
  for (const c of ws) w = c === "\t" ? w + 4 - (w % 4) : w + 1;
  return w;
}

/** Per line: true where it lies in the frontmatter or a fenced block. */
function blockedLines(text: string, lines: string[]): boolean[] {
  const ranges = [...fencedRanges(text)];
  const fm = frontmatterEnd(text);
  if (fm) ranges.push({ from: 0, to: fm });
  ranges.sort((a, b) => a.from - b.from);
  const out = new Array<boolean>(lines.length).fill(false);
  let off = 0;
  let k = 0;
  lines.forEach((l, i) => {
    while (k < ranges.length && ranges[k].to <= off) k++;
    out[i] = k < ranges.length && ranges[k].from <= off;
    off += l.length + 1;
  });
  return out;
}

interface Cleaned {
  text: string;
  /** The line held only a comment (or the inside of one). */
  comment: boolean;
}

/** Comment spans blanked, across lines. `open` carries the closing marker of a comment still open. */
function stripComments(line: string, open: { close: string | null }): Cleaned {
  let s = line;
  let out = "";
  let hadComment = false;
  for (;;) {
    if (open.close) {
      const i = s.indexOf(open.close);
      hadComment = true;
      if (i < 0) return { text: out, comment: hadComment && !out.trim() };
      s = s.slice(i + open.close.length);
      open.close = null;
    }
    const m = /%%|<!--/.exec(s);
    if (!m) return { text: out + s, comment: hadComment && !(out + s).trim() };
    out += s.slice(0, m.index);
    s = s.slice(m.index + m[0].length);
    open.close = m[0] === "%%" ? "%%" : "-->";
  }
}

/** The pieces of a page, in order. Blank lines produce nothing; anything else that is not prose produces a `reset`. */
export function readPieces(text: string): Piece[] {
  return read(text, 0);
}

/** The body lines of a callout starting after line `i`, with their `>` markers removed (one per line, so line numbers hold). */
function bodyOf(lines: string[], blocked: boolean[], i: number): string[] {
  const body: string[] = [];
  for (let j = i + 1; j < lines.length && !blocked[j] && QUOTE_LINE.test(lines[j]); j++) body.push(lines[j].replace(/^[ \t]*>[ \t]?/, ""));
  return body;
}

const shift = (p: Piece, by: number): Piece => {
  switch (p.kind) {
    case "para":
    case "heading":
      return { ...p, line: p.line + by };
    case "callout":
      return { ...p, line: p.line + by, body: p.body.map((b) => shift(b, by)) };
    case "list": {
      const move = (it: ListItem): ListItem => ({ ...it, line: it.line + by, children: it.children.map(move) });
      return { kind: "list", items: p.items.map(move) };
    }
    case "reset":
      return p;
  }
};

function read(text: string, base: number): Piece[] {
  const lines = text.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  const blocked = blockedLines(text, lines);
  const pieces: Piece[] = [];
  const comment = { close: null as string | null };
  let math = false;
  let items: ListItem[] | null = null; // the open list's roots
  let stack: ListItem[] = [];
  let lastWasItem = false;

  const reset = () => {
    lastWasItem = false;
    items = null;
    stack = [];
    pieces.push({ kind: "reset" });
  };
  const addItem = (m: RegExpExecArray, line: number) => {
    const item: ListItem = { text: (m[3] ?? "").trim(), line, width: indentWidth(m[1]), children: [] };
    while (stack.length && stack[stack.length - 1].width >= item.width) stack.pop();
    if (stack.length) stack[stack.length - 1].children.push(item);
    else {
      if (!items) pieces.push({ kind: "list", items: (items = []) });
      items.push(item);
    }
    stack.push(item);
  };

  let skipTo = -1; // the last line of a callout already read
  lines.forEach((raw, i) => {
    if (i <= skipTo) return;
    if (blocked[i]) return reset();
    const c = stripComments(raw, comment);
    if (c.comment) return reset();
    const l = c.text;
    if (math || /^\s*\$\$/.test(l)) {
      const n = (l.match(/\$\$/g) ?? []).length;
      math = math ? n === 0 : n % 2 === 1;
      return reset();
    }
    if (!l.trim()) return; // a blank line: a lead-in may still be followed by its list
    const co = CALLOUT.exec(l);
    if (co && EXAMPLE_TYPES.has(co[1].toLowerCase())) {
      const body = bodyOf(lines, blocked, i);
      skipTo = i + body.length;
      reset();
      return void pieces.push({ kind: "callout", title: co[2].trim(), line: i, body: read(body.join("\n"), i + 1) });
    }
    if (QUOTE.test(l) || TABLE.test(l) || HR.test(l)) return reset();
    const h = HEADING.exec(l);
    if (h) {
      items = null;
      stack = [];
      return void pieces.push({ kind: "heading", text: h[1], line: i });
    }
    if (TAGS_ONLY.test(l)) return; // a line of only #tags sits between a lead-in and its list
    const m = ITEM.exec(l);
    if (m) {
      addItem(m, i);
      lastWasItem = true;
      return;
    }
    const lead = /^[ \t]*/.exec(l)![0];
    if (items && indentWidth(lead) >= 2) return; // the continuation of an item: not a member, not a lead-in
    if (indentWidth(lead) >= 4 && !lastWasItem) return reset(); // indented code
    lastWasItem = false;
    items = null;
    stack = [];
    pieces.push({ kind: "para", text: l.trim(), line: i });
  });
  return base ? pieces.map((p) => shift(p, base)) : pieces;
}
