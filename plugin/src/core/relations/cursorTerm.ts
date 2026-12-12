// Which term the cursor is on (SPEC 6n, following the term). Pure: a line of text, a column and the book's term matcher.

import { findMatches, type TermMatcher } from "../termMatcher";
import type { TermKey } from "./relationTypes";

/**
 * The main-term key of the glossary term that `ch` (a column in `line`, 0-based) touches, or null. A bold term (`**cache**`) and a
 * plain mention both count (the markers are not word characters); the edges count, so a cursor just after the word is on it.
 * An alias gives its main term (`mainOf`: any lower-cased form to its main term's key).
 */
export function termAtColumn(line: string, ch: number, matcher: TermMatcher | null, mainOf: ReadonlyMap<string, string>): TermKey | null {
  if (!matcher || !line || ch < 0 || ch > line.length) return null;
  const hits = findMatches(matcher, line).filter((m) => m.from <= ch && ch <= m.to);
  if (!hits.length) return null;
  // Between two touching terms the one the cursor is inside wins; at an edge shared by both, the one that starts there.
  const best = hits.find((m) => m.from <= ch && ch < m.to) ?? hits[0];
  return mainOf.get(best.key) ?? best.key;
}

/** The term to show after a move: the one found, else the one shown before (a cursor on no term keeps the last term). */
export const followTerm = (previous: TermKey | null, found: TermKey | null): TermKey | null => found ?? previous;
