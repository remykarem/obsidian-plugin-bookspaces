// "Add to concepts": the term and the definition a note suggests. Pure.
// Term: the first level-1 heading, else the file name. Definition: the first plain paragraph, as one line.

import { cleanDefinition, cleanTerm } from "./concepts";

export interface NoteConcept {
  term: string;
  definition: string;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const H1 = /^ {0,3}#[ \t]+(.*)$/;
const ANY_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const QUOTE = /^ {0,3}>/;
const LIST = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const IMAGE_ONLY = /^[ \t]*(?:!\[[^\]]*\]\([^)]*\)|!\[\[[^\]]*\]\])(?:[ \t]*(?:!\[[^\]]*\]\([^)]*\)|!\[\[[^\]]*\]\]))*[ \t]*$/;
const TABLE_DELIM = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)+\|?[ \t]*$/;
const INDENTED = /^(?: {4}|\t)/;
const FOOTNOTE = /^ {0,3}\[\^[^\]]+\]:/;

/** Text with the inline markup that would clutter a term taken off: wikilinks, links, bold, italic, highlight, strike, code ticks. */
function plainText(s: string): string {
  return s
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, "$2")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(^|[^\w])_([^_]+)_(?=[^\w]|$)/g, "$1$2")
    .replace(/`([^`]*)`/g, "$1");
}

/** The lines after the frontmatter block (none removed when there is no closed block). */
function afterFrontmatter(lines: string[]): string[] {
  if (lines[0]?.trimEnd() !== "---") return lines;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trimEnd();
    if (t === "---" || t === "...") return lines.slice(i + 1);
  }
  return lines;
}

/** Lines outside code fences and `$$` math blocks, in order, with their text. */
function proseLines(lines: string[]): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let math = false;
  for (const l of lines) {
    if (fence) {
      const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
      out.push("\u0000"); // a placeholder that keeps the block boundary: not plain text
      continue;
    }
    const f = FENCE.exec(l);
    if (f) {
      fence = f[1];
      out.push("\u0000");
      continue;
    }
    if (math || /^[ \t]*\$\$/.test(l)) {
      const opens = (l.match(/\$\$/g) ?? []).length;
      if (!math && opens % 2 === 1) math = true;
      else if (math && opens % 2 === 1) math = false;
      out.push("\u0000");
      continue;
    }
    out.push(l);
  }
  return out;
}

const isBlank = (l: string) => l.trim() === "";

/** The first plain paragraph of the lines, joined with single spaces; "" when there is none. */
function firstParagraph(lines: string[]): string {
  const para: string[] = [];
  let comment = false;
  let skipping = false; // inside a list, quote, table or comment: until a blank line
  let inList = false; // indented lines after a list item still belong to it
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (comment) {
      if (l.includes("-->")) comment = false;
      continue;
    }
    if (isBlank(l)) {
      if (para.length) break;
      skipping = false;
      continue;
    }
    if (l === "\u0000") {
      if (para.length) break;
      skipping = inList = false;
      continue;
    }
    const leadComment = /^[ \t]*<!--/.test(l);
    const table = /^[ \t]*\|/.test(l) || (l.includes("|") && TABLE_DELIM.test(lines[i + 1] ?? ""));
    const list = LIST.test(l);
    const block = ANY_HEADING.test(l) || QUOTE.test(l) || list || HR.test(l) || IMAGE_ONLY.test(l) || FOOTNOTE.test(l) || leadComment || table;
    if (block) {
      if (para.length) break;
      if (leadComment && !l.includes("-->")) comment = true;
      skipping = !ANY_HEADING.test(l) && !HR.test(l) && !IMAGE_ONLY.test(l) && !leadComment;
      inList = list;
      continue;
    }
    if (!para.length) {
      if (skipping) continue; // a lazy continuation line of the block above
      if (inList && /^[ \t]/.test(l)) continue; // an indented paragraph of a list item
      if (INDENTED.test(l)) continue; // an indented code block
      inList = false;
    }
    para.push(l.trim());
  }
  return cleanDefinition(para.join(" "));
}

/** The text of the first level-1 heading outside frontmatter and code fences, or "". */
function firstH1(lines: string[]): string {
  for (const l of lines) {
    const m = H1.exec(l);
    if (!m) continue;
    const t = cleanTerm(plainText(m[1].replace(/[ \t]+#+[ \t]*$/, "").replace(/^#+[ \t]*$/, "")));
    if (t) return t;
  }
  return "";
}

/** What "Add to concepts" suggests for a note (`basename`: its file name without the extension). */
export function conceptFromNote(text: string, basename: string): NoteConcept {
  const lines = proseLines(afterFrontmatter(text.replace(/\r\n?/g, "\n").split("\n")));
  return { term: firstH1(lines) || cleanTerm(basename), definition: firstParagraph(lines) };
}
