// Which glossary terms a page's text mentions: the term matcher over the text, minus the places the
// term marks skip (code, links, headings, bold, math, comments, HTML, tags, frontmatter). Pure.

import { findMatches, type TermMatcher } from "./termMatcher";
import { dropExcluded, frontmatterEnd, type Range } from "./termSkip";

const FENCE = /^[ \t]*(`{3,}|~{3,})/;

/** The fenced code blocks (an unclosed fence runs to the end), as ranges. */
export function fencedRanges(text: string): Range[] {
  const out: Range[] = [];
  let open: { from: number; mark: string } | null = null;
  let off = 0;
  for (const line of text.split("\n")) {
    const m = FENCE.exec(line);
    if (!open && m) open = { from: off, mark: m[1] };
    else if (open && m && m[1][0] === open.mark[0] && m[1].length >= open.mark.length) {
      out.push({ from: open.from, to: off + line.length });
      open = null;
    }
    off += line.length + 1;
  }
  if (open) out.push({ from: open.from, to: text.length });
  return out;
}

const BOLD_RE = /(\*\*|__)[^\n]+?\1/g;

/** Inline places to skip, each found on text with the fenced blocks blanked out. */
const INLINE: RegExp[] = [
  /(`+)[\s\S]*?[^`]\1(?!`)/g, // inline code
  /!?\[\[[^\]\n]*\]\]/g, // wikilinks and embeds
  /!?\[[^\]\n]*\]\([^)\n]*\)/g, // Markdown links and images
  /<?https?:\/\/[^\s>)]+>?/g, // URLs and autolinks
  /^#{1,6}[ \t].*$/gm, // headings
  BOLD_RE, // bold
  /\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, // math
  /%%[\s\S]*?%%|<!--[\s\S]*?-->/g, // comments
  /<\/?[A-Za-z][^>\n]*>/g, // HTML tags
  /(?<![\p{L}\p{N}_/&])#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/gu, // #tags
];

/** Every range of `text` where a term must not count. `bold: false` leaves bold text countable (a definition is a mention too). */
export function skipRanges(text: string, { bold = true }: { bold?: boolean } = {}): Range[] {
  const fences = fencedRanges(text);
  let masked = text;
  for (const r of fences) masked = masked.slice(0, r.from) + " ".repeat(r.to - r.from) + masked.slice(r.to);
  const out: Range[] = [...fences];
  const fm = frontmatterEnd(text);
  if (fm) out.push({ from: 0, to: fm });
  for (const re of INLINE) {
    if (!bold && re === BOLD_RE) continue;
    for (const m of masked.matchAll(re)) out.push({ from: m.index!, to: m.index! + m[0].length });
  }
  return out;
}

/** The keys (lower-cased terms) of the terms mentioned in `text`, each once. */
export function mentionedKeys(text: string, matcher: TermMatcher): Set<string> {
  return new Set(dropExcluded(findMatches(matcher, text), skipRanges(text)).map((m) => m.key));
}
