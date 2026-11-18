// Splits Markdown into prose blocks for the glossary extractor, dropping what must never
// yield terms (frontmatter, fences, math blocks, headings, tables, comments). Pure.

export interface Piece {
  text: string;
  /** Offset of `text` in the original document. */
  off: number;
}
/** Consecutive prose lines of one paragraph, list item, quote or callout title. */
export interface Block {
  pieces: Piece[];
}

interface Line {
  text: string;
  off: number;
}

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}#{1,6}(\s|$)/;
const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const SETEXT = /^ {0,3}(=+|-+)\s*$/;
const TABLE_DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const LIST = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+)(\[[ xX]\]\s+)?/;
const CALLOUT = /^\[![^\]]+\][+-]?/;

export function splitLines(text: string): Line[] {
  const out: Line[] = [];
  let off = 0;
  for (const raw of text.split("\n")) {
    out.push({ text: raw.endsWith("\r") ? raw.slice(0, -1) : raw, off });
    off += raw.length + 1;
  }
  return out;
}

function stripQuote(t: string): { rest: string; shift: number; depth: number } {
  let rest = t;
  let depth = 0;
  for (;;) {
    const m = /^ {0,3}>[ \t]?/.exec(rest);
    if (!m) break;
    rest = rest.slice(m[0].length);
    depth++;
  }
  return { rest, shift: t.length - rest.length, depth };
}

/** Marks lines that are not prose: frontmatter, fences, math blocks, comments. */
function skippedLines(lines: Line[]): boolean[] {
  const skip = new Array<boolean>(lines.length).fill(false);
  let i = 0;
  if (lines.length && /^---\s*$/.test(lines[0].text)) {
    const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l.text));
    if (end > 0) for (; i <= end; i++) skip[i] = true;
  }
  let fence: string | null = null;
  let math = false;
  let comment = false;
  for (; i < lines.length; i++) {
    const t = stripQuote(lines[i].text).rest;
    if (fence !== null) {
      skip[i] = true;
      const m = FENCE.exec(t);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
    } else if (math) {
      skip[i] = true;
      if (t.includes("$$")) math = false;
    } else if (comment) {
      skip[i] = true;
      if (t.includes("-->")) comment = false;
    } else {
      const f = FENCE.exec(t);
      if (f && !(f[1][0] === "`" && f[2].includes("`"))) {
        fence = f[1];
        skip[i] = true;
      } else if (t.trimStart().startsWith("$$")) {
        skip[i] = true;
        math = (t.match(/\$\$/g) ?? []).length === 1;
      } else if (t.includes("<!--") && !t.includes("-->", t.indexOf("<!--"))) {
        skip[i] = true;
        comment = true;
      }
    }
  }
  return skip;
}

/** Marks headings (ATX and setext) and table rows. */
function structuralLines(lines: Line[], skip: boolean[]): boolean[] {
  const bad = new Array<boolean>(lines.length).fill(false);
  const txt = (n: number) => stripQuote(lines[n].text).rest;
  for (let n = 0; n < lines.length; n++) {
    if (skip[n]) continue;
    const t = txt(n);
    if (HEADING.test(t)) bad[n] = true;
    else if (SETEXT.test(t) && n > 0 && !skip[n - 1] && txt(n - 1).trim() && !HEADING.test(txt(n - 1))) {
      bad[n - 1] = true;
      bad[n] = true;
    } else if (TABLE_DELIM.test(t) && t.includes("-") && t.includes("|") && n > 0 && txt(n - 1).includes("|")) {
      bad[n - 1] = true;
      bad[n] = true;
      for (let k = n + 1; k < lines.length && !skip[k] && txt(k).trim() && txt(k).includes("|"); k++) bad[k] = true;
    }
  }
  return bad;
}

/** The prose blocks of a document, in order. */
export function proseBlocks(text: string): Block[] {
  const lines = splitLines(text);
  const skip = skippedLines(lines);
  const bad = structuralLines(lines, skip);
  const blocks: Block[] = [];
  let cur: Block | null = null;
  let depth = 0;
  const flush = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };
  lines.forEach((line, n) => {
    if (skip[n] || bad[n]) return flush();
    const q = stripQuote(line.text);
    const hr = HR.test(q.rest);
    if (hr || !q.rest.trim()) return flush();
    let content = q.rest;
    let shift = q.shift;
    const li = LIST.exec(content);
    const startsNew = !!li || q.depth !== depth || !cur;
    if (li) {
      content = content.slice(li[0].length);
      shift += li[0].length;
    }
    const lead = content.length - content.trimStart().length;
    const piece: Piece = { text: content.trim(), off: line.off + shift + lead };
    if (startsNew) flush();
    depth = q.depth;
    if (!cur) cur = { pieces: [] };
    (cur as Block).pieces.push(piece);
    if (CALLOUT.test(piece.text)) flush();
  });
  flush();
  return blocks;
}
