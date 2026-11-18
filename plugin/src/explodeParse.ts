// Reading a note for "Convert note into a Bookspace": its ATX headings and the text between them.
// Pure: no Obsidian imports. Setext headings (underlined with === or ---) are not headings here.

export interface Heading {
  /** 0-based line in `ParsedNote.lines` */
  line: number;
  level: number;
  /** the heading as plain text (markup removed, brackets removed); "" when empty */
  title: string;
}

export interface ParsedNote {
  /** The note's lines with the frontmatter removed and CRLF turned into LF. */
  lines: string[];
  headings: Heading[];
}

/** A heading at or above the split level, with the text up to the next such heading. */
export interface Section {
  heading: Heading;
  /** the text under the heading, without leading or trailing blank lines (deeper headings stay) */
  content: string[];
}

export interface Split {
  /** text before the first heading */
  preamble: string[];
  sections: Section[];
}

const isBlank = (l: string) => l.trim() === "";

/** Drop a leading `---` ... `---` (or `...`) block, if the note starts with one. */
function dropFrontmatter(lines: string[]): string[] {
  if (lines[0]?.trimEnd() !== "---") return lines;
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i])) return lines.slice(i + 1);
  }
  return lines;
}

/** Plain text for a title: links, emphasis, code marks, HTML tags and escapes removed. */
export function cleanHeading(raw: string): string {
  return raw
    .replace(/!?\[\[([^\]]*?)\]\]/g, (_m, inner: string) => (inner.split("|").pop() ?? "").split("#").join(" "))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>\n]+>/g, "")
    .replace(/(\*\*|__|~~|==|`)/g, "")
    .replace(/(^|[^\w\\])[*_]+|[*_]+(?=$|[^\w])/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>^])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;

function atx(line: string): { level: number; title: string } | null {
  const m = ATX.exec(line.replace(/\s+$/, ""));
  if (!m) return null;
  const rest = (m[2] ?? "").replace(/[ \t]+#+$/, "").replace(/^#+$/, "");
  return { level: m[1].length, title: cleanHeading(rest) };
}

interface Scan {
  fence: string | null; // the opening fence, e.g. "```" or "~~~~"
  math: boolean;
  comment: boolean;
}

/** Advance the comment state over one line (not in a fence or math block). */
function scanComment(line: string, inComment: boolean): boolean {
  let c = inComment;
  let i = 0;
  while (i < line.length) {
    const next = c ? line.indexOf("-->", i) : line.indexOf("<!--", i);
    if (next < 0) break;
    c = !c;
    i = next + (c ? 4 : 3);
  }
  return c;
}

/** Updates the scan state for a line that is not a heading; returns nothing, mutates `st`. */
function advance(line: string, st: Scan): void {
  if (st.fence) {
    const m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
    if (m && m[1][0] === st.fence[0] && m[1].length >= st.fence.length) st.fence = null;
    return;
  }
  if (st.math) {
    if ((line.split("$$").length - 1) % 2 === 1) st.math = false;
    return;
  }
  if (!st.comment) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (f) return void (st.fence = f[1]);
    if ((line.split("$$").length - 1) % 2 === 1) return void (st.math = true);
  }
  st.comment = scanComment(line, st.comment);
}

/** Every ATX heading outside code fences, `$$` blocks and HTML comments. */
export function findHeadings(lines: string[]): Heading[] {
  const st: Scan = { fence: null, math: false, comment: false };
  const out: Heading[] = [];
  lines.forEach((line, i) => {
    const h = !st.fence && !st.math && !st.comment ? atx(line) : null;
    if (h) out.push({ line: i, ...h });
    advance(line, st);
  });
  return out;
}

export function parseNote(text: string): ParsedNote {
  const lines = dropFrontmatter(text.replace(/\r\n?/g, "\n").split("\n"));
  return { lines, headings: findHeadings(lines) };
}

/**
 * The Part level is the shallowest heading level in the note; the levels it can be split down to
 * are the deeper ones that exist. `null` when there is nothing to split (no headings, or only one level).
 */
export function offeredLevels(note: ParsedNote): { part: number; levels: number[] } | null {
  if (note.headings.length === 0) return null;
  const part = Math.min(...note.headings.map((h) => h.level));
  const levels = [...new Set(note.headings.map((h) => h.level))].filter((l) => l > part).sort((a, b) => a - b);
  return levels.length ? { part, levels } : null;
}

function trimBlank(lines: string[]): string[] {
  let a = 0;
  let b = lines.length;
  while (a < b && isBlank(lines[a])) a++;
  while (b > a && isBlank(lines[b - 1])) b--;
  return lines.slice(a, b);
}

/** Split at every heading of level <= `level`. */
export function splitAt(note: ParsedNote, level: number): Split {
  const marks = note.headings.filter((h) => h.level <= level);
  const slice = (from: number, to: number) => trimBlank(note.lines.slice(from, to));
  const preamble = slice(0, marks.length ? marks[0].line : note.lines.length);
  const sections = marks.map((h, i) => ({
    heading: h,
    content: slice(h.line + 1, i + 1 < marks.length ? marks[i + 1].line : note.lines.length),
  }));
  return { preamble, sections };
}
