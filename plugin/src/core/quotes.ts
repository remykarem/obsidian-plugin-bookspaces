// The Quotes page's data: the blockquotes of a page text, each with the paragraph above it as its comment. Pure.

import { crumbText, type PageCrumb } from "./tags";
import { tagsOf } from "./quoteTags";
import { headingsByLine } from "./headings";

/** One quote of a page. */
export interface Quote {
  /** The paragraph directly above the quote; empty when there is none. */
  comment: string;
  /** The quote without its `>` markers (one marker and one following space per line), as Markdown. A final `— ...` paragraph is not in it: it is `reference`. */
  text: string;
  /** The text of a final `— ` paragraph (without the dash); absent when the quote has none. */
  reference?: string;
  /** The `#tags` of the comment, without the `#`; absent when there are none. */
  tags?: string[];
  /** The plain text of the closest heading above the quote (any level); absent when there is none. */
  heading?: string;
  /** 0-based line of the quote's first `>` line. */
  line: number;
  /** Offsets in the page text: the start of the first `>` line (its indent excluded) and the end of the last one. */
  start: number;
  end: number;
}

/** A quote with the page it is on and where that page sits in the book. */
export interface PageQuote extends Quote {
  path: string;
  /** Where the quote lives: a page of the book, or the book's quotes inbox. */
  origin: "page" | "inbox";
  /** Inbox quotes: the block exactly as written, so an edit or delete can check it is unchanged. */
  raw?: string;
  /** The grey line: the part, the ancestor pages, then the page (`Part › Parent › Page`). */
  source: string;
}

const QUOTE_LINE = /^\s*>/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}#{1,6}(\s|$)/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^\s*([-*+]|\d+[.)])(\s|$)/;
/** A callout opens with `> [!type]`, also foldable (`[!type]-`, `[!type]+`). */
const CALLOUT = /^\s*>\s*\[![^\]\s]+\]/;

const isBlank = (l: string) => l.trim() === "";
/** Text a comment can be made of: not blank, a heading, a rule, a fence, a list item or a quote line. */
const isPlain = (l: string) => !isBlank(l) && !HEADING.test(l) && !RULE.test(l) && !FENCE.test(l) && !LIST_ITEM.test(l) && !QUOTE_LINE.test(l);

/** The first line after the frontmatter (0 when the page has none). */
function bodyStart(lines: string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) return i + 1;
  return 0; // never closed: not frontmatter
}

/** The paragraph that ends at line `end`, joined into one line; empty when line `end` is not plain text. */
function paragraphAt(lines: string[], end: number): string {
  if (end < 0 || !isPlain(lines[end])) return "";
  let from = end;
  while (from > 0 && isPlain(lines[from - 1])) from--;
  return lines
    .slice(from, end + 1)
    .map((l) => l.trim())
    .join(" ");
}

/** The comment of a quote starting at line `s`: the paragraph touching it, or separated from it by exactly one blank line. */
function commentFor(lines: string[], s: number): string {
  if (s === 0) return "";
  if (!isBlank(lines[s - 1])) return paragraphAt(lines, s - 1);
  return paragraphAt(lines, s - 2);
}

const REFERENCE = /^—[ \t]+(\S.*)$/;

/** Split a quote body into its text and its reference: a last paragraph of one line starting `— ` (when something precedes it). */
export function splitReference(body: string): { text: string; reference?: string } {
  const lines = body.split("\n");
  let k = lines.length - 1;
  while (k >= 0 && isBlank(lines[k])) k--;
  let from = k;
  while (from > 0 && !isBlank(lines[from - 1])) from--;
  if (k < 0 || from !== k || from === 0) return { text: body };
  const m = REFERENCE.exec(lines[k].trim());
  if (!m) return { text: body };
  const text = lines.slice(0, from).join("\n").replace(/\n+$/, "").replace(/\s+$/, "");
  return text.trim() ? { text, reference: m[1].trim() } : { text: body };
}

/** `>` markers off: the first marker of each line and one space after it. A nested `>>` keeps its inner marker. */
const strip = (l: string) => l.replace(/^\s*>[ \t]?/, "");

/**
 * Every quote of a page: a run of consecutive `>` lines (a blank line starts a new one; a nested `>>` stays in
 * its outer quote). Callouts (`> [!type]`, and what is in them), fenced code and the frontmatter are left out.
 * Quotes under list items count.
 */
export function extractQuotes(text: string): Quote[] {
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  const starts: number[] = [];
  let at = 0;
  for (const l of text.split("\n")) {
    starts.push(at);
    at += l.length + 1;
  }
  const heads = headingsByLine(lines);
  const out: Quote[] = [];
  const last: number[] = []; // the last line of each quote in `out`
  let fence: string | null = null; // the fence character and length that closes the open block
  let i = bodyStart(lines);
  while (i < lines.length) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (fence !== null) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      i++;
      continue;
    }
    if (f) {
      fence = f[1];
      i++;
      continue;
    }
    if (!QUOTE_LINE.test(line)) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < lines.length && QUOTE_LINE.test(lines[j + 1])) j++;
    const q = quoteOf(lines, starts, i, j);
    if (q && heads[i]) q.heading = heads[i];
    if (q) {
      out.push(q);
      last.push(j);
    }
    i = j + 1;
  }
  inheritComments(lines, out, last);
  return out;
}

/** How many quotes back a quote looks for a comment. */
export const MAX_COMMENT_HOPS = 10;

/**
 * A quote with no comment of its own that follows another quote (touching it, or one blank line away) takes that
 * quote's comment, and so on back along the chain: at most MAX_COMMENT_HOPS quotes back, which also stops any loop.
 */
function inheritComments(lines: string[], quotes: Quote[], last: number[]): void {
  const own = quotes.map((q) => q.comment);
  for (let k = 1; k < quotes.length; k++) {
    if (own[k]) continue;
    let at = k;
    for (let hop = 0; hop < MAX_COMMENT_HOPS && at > 0; hop++) {
      const gap = quotes[at].line - last[at - 1] - 1; // lines between the two quotes
      if (gap > 1 || (gap === 1 && !isBlank(lines[last[at - 1] + 1]))) break;
      at--;
      if (own[at]) {
        quotes[k].comment = own[at];
        const tags = tagsOf(own[at]);
        if (tags.length) quotes[k].tags = tags;
        break;
      }
    }
  }
}

function quoteOf(lines: string[], starts: number[], i: number, j: number): Quote | null {
  if (CALLOUT.test(lines[i])) return null;
  const body = lines.slice(i, j + 1).map(strip).join("\n").replace(/^\n+|\n+$/g, "");
  if (!body.trim()) return null;
  const indent = lines[i].length - lines[i].trimStart().length;
  const comment = commentFor(lines, i);
  const { text, reference } = splitReference(body);
  const tags = tagsOf(comment);
  const q: Quote = { comment, text, line: i, start: starts[i] + indent, end: starts[j] + lines[j].length };
  if (reference !== undefined) q.reference = reference;
  if (tags.length) q.tags = tags;
  return q;
}

/** A quote that is worth folding: several lines, or long. */
export const isLongQuote = (text: string): boolean => text.split("\n").length > 4 || text.length > 280;

/** The quotes of a page as list items: the page's crumbs and title become the source line. */
export function pageQuotes(page: PageCrumb & { title: string }, quotes: readonly Quote[]): PageQuote[] {
  const source = crumbText([...page.crumbs, page.title]);
  return quotes.map((q) => ({ ...q, path: page.path, origin: "page" as const, source }));
}

/** What the Quotes filter searches in: comment, text, reference, tags (with `#`) and source. */
export const quoteSearchText = (x: Pick<PageQuote, "comment" | "text" | "source" | "reference" | "tags">): string[] => [
  x.comment,
  x.text,
  x.source,
  x.reference ?? "",
  ...(x.tags ?? []).map((t) => `#${t}`),
];

/** Items whose comment, quote text, reference, tags or source contains `query` (case-insensitive); all of them for a blank query. */
export function filterQuotes<T extends Pick<PageQuote, "comment" | "text" | "source" | "reference" | "tags">>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((x) => quoteSearchText(x).some((s) => s.toLowerCase().includes(q)));
}

/** Where `quote` is in `text` now: the same quote text (the one nearest its old line), else null when it is gone. */
export function relocateQuote(text: string, quote: Pick<Quote, "text" | "line">): Quote | null {
  const same = extractQuotes(text).filter((q) => q.text === quote.text);
  if (!same.length) return null;
  return same.reduce((a, b) => (Math.abs(b.line - quote.line) < Math.abs(a.line - quote.line) ? b : a));
}
