// Builds the Glossary list from per-page terms: dedupe, sort, group by letter, filter. Pure.

import type { Term } from "./glossaryExtract";

export interface PageTerms {
  path: string;
  title: string;
  terms: Term[];
}

export interface GlossaryEntry extends Term {
  path: string;
  title: string;
  /** Position of the page in the book (listed pages first, then Unsorted). */
  order: number;
}

export interface LetterGroup {
  letter: string;
  entries: GlossaryEntry[];
}

/** Shown after a term whose sentence is only the term itself. */
export const LONE_TEXT = "(see page)";

/** The text of an entry as the Glossary page shows it after the term. */
export const entryText = (e: Pick<GlossaryEntry, "lone" | "sentence">): string => (e.lone ? LONE_TEXT : e.sentence);

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The text a term is sorted and grouped by: no leading punctuation, accents folded. */
export function sortKey(term: string): string {
  const folded = term.normalize("NFD").replace(/\p{M}+/gu, "");
  return folded.replace(/^[^\p{L}\p{N}]+/u, "") || folded;
}

/** The heading a term is listed under: its first letter in capitals, `#` for digits and symbols. */
export function letterOf(term: string): string {
  const first = [...sortKey(term)][0] ?? "";
  return /\p{L}/u.test(first) ? first.toUpperCase() : "#";
}

/** All entries, one per (page, bold occurrence), sorted by term, then page order, then position. */
export function buildGlossary(pages: PageTerms[]): GlossaryEntry[] {
  const out: GlossaryEntry[] = [];
  pages.forEach((p, order) => {
    const seen = new Set<string>();
    for (const t of p.terms) {
      const key = `${t.sentenceStart}|${t.term.toLowerCase()}`;
      if (seen.has(key)) continue; // the same term twice in one sentence is one entry
      seen.add(key);
      out.push({ ...t, path: p.path, title: p.title, order });
    }
  });
  const keyed = out.map((e) => ({ e, k: sortKey(e.term) }));
  keyed.sort((a, b) => collator.compare(a.k, b.k) || a.e.order - b.e.order || a.e.start - b.e.start);
  return keyed.map((x) => x.e);
}

/** Group sorted entries under letter headings, in order of first appearance. */
export function groupByLetter(entries: GlossaryEntry[]): LetterGroup[] {
  const groups = new Map<string, GlossaryEntry[]>();
  for (const e of entries) {
    const l = letterOf(e.term);
    if (!groups.has(l)) groups.set(l, []);
    groups.get(l)!.push(e);
  }
  return [...groups].map(([letter, list]) => ({ letter, entries: list }));
}

/** Entries whose term, sentence or page title contains `filter` (case-insensitive). */
export function filterGlossary(entries: GlossaryEntry[], filter: string): GlossaryEntry[] {
  const f = filter.trim().toLowerCase();
  if (!f) return entries;
  return entries.filter((e) => [e.term, e.sentence, e.title].some((x) => x.toLowerCase().includes(f)));
}
