// The term list the Related pages count with, and the counting itself. Pure.
// The terms are the book's glossary lines (bold terms and concepts); an alias counts as its main term.

import { buildMatcher, findMatches, type TermMatcher } from "./termMatcher";
import { skipRanges } from "./pageMentions";
import { dropExcluded } from "./termSkip";
import type { Counts } from "./related";

export interface TermLine {
  term: string;
  /** Set on an alias line: the main term it is another form of. */
  aliasOf?: string;
}

export interface TermList {
  /** Identifies the list: equal text means the same counts for the same page. */
  signature: string;
  matcher: TermMatcher | null;
  /** Lower-cased form (any spelling) to the lower-cased main term. */
  mainOf: ReadonlyMap<string, string>;
  /** Lower-cased main term to its spelling in the glossary (the first line that spells it). */
  display: ReadonlyMap<string, string>;
}

/** The list for glossary lines. A form that is a main term anywhere counts as itself, even when another line calls it an alias. */
export function buildTermList(lines: TermLine[]): TermList {
  const mainOf = new Map<string, string>();
  const display = new Map<string, string>();
  for (const l of lines) {
    if (l.aliasOf !== undefined) continue;
    const k = l.term.toLowerCase();
    mainOf.set(k, k);
    if (!display.has(k)) display.set(k, l.term);
  }
  for (const l of lines) {
    if (l.aliasOf === undefined) continue;
    const k = l.term.toLowerCase();
    const main = l.aliasOf.toLowerCase();
    if (!mainOf.has(k)) mainOf.set(k, main);
    if (!display.has(main)) display.set(main, l.aliasOf);
  }
  const signature = [...mainOf].map(([k, m]) => `${k}\u0001${m}`).sort().join("\u0002");
  return { signature, matcher: buildMatcher([...mainOf.keys()]), mainOf, display };
}

/** Mentions of each main term in `text`: whole words, case-insensitive, outside the places the term marks skip, except bold: a definition counts as a mention here. */
export function countTerms(text: string, list: TermList): Counts {
  const out = new Map<string, number>();
  if (!list.matcher) return out;
  for (const m of dropExcluded(findMatches(list.matcher, text), skipRanges(text, { bold: false }))) {
    const main = list.mainOf.get(m.key) ?? m.key;
    out.set(main, (out.get(main) ?? 0) + 1);
  }
  return out;
}
