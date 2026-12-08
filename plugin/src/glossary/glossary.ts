// Builds the Glossary list from per-page terms: dedupe, sort, group by letter, filter. Pure.

import type { Concept } from "../core/concepts";
import type { Term } from "./glossaryExtract";
import { cleanInline } from "./glossaryInline";
import { seeText } from "../core/aliasText";

export interface PageTerms {
  path: string;
  title: string;
  terms: Term[];
}

/** The book a line was imported from (`bookspaceImportGlossary`). */
export interface ImportedFrom {
  root: string;
  /** The book's title, as the book list shows it. */
  title: string;
  /** Whether that book's own Glossary option is on (its Glossary page is only there then). */
  glossary: boolean;
}

export interface GlossaryEntry extends Term {
  path: string;
  title: string;
  /** Position of the page in the book (listed pages first, then Unsorted). */
  order: number;
  /** A line of the book's concepts file rather than a bold term of a page: `path` is that file. */
  concept?: boolean;
  /** Set only on a line imported from another book; `path` is then a page of that book. */
  fromBook?: ImportedFrom;
}

/** The book's concepts file as a source of glossary lines. */
export interface ConceptSource {
  path: string;
  /** Shown as the source, where a page title would be. */
  title: string;
  concepts: Concept[];
}

/** What a concept line says as glossary entries: the concept (a concept without a definition is a lone term), then one entry per alias. */
function conceptEntries(c: Concept, src: ConceptSource, order: number): GlossaryEntry[] {
  const sentence = cleanInline(c.definition);
  const base = { path: src.path, title: src.title, order, concept: true, sentenceStart: c.lineStart, hl: [0, 0] as [number, number] };
  const main: GlossaryEntry = {
    ...base, term: c.term, sentence, lone: !sentence, start: c.start, end: c.end, line: c.line, ch: c.ch,
    ...(c.aliases ? { aliases: c.aliases.map((a) => a.term) } : {}),
  };
  const aliases = (c.aliases ?? []).map((a): GlossaryEntry => ({
    ...base, term: a.term, sentence: "", lone: false, start: a.start, end: a.end, line: c.line, ch: a.ch, aliasOf: c.term, mainStart: c.start,
  }));
  return [main, ...aliases];
}

/** An alias entry: another form of a term, which says `see <main>` where a definition would be. */
export const isAlias = (e: Pick<GlossaryEntry, "aliasOf">): boolean => e.aliasOf !== undefined;

export interface LetterGroup {
  letter: string;
  entries: GlossaryEntry[];
}

/** Shown after a term that has no definition (its sentence is only the term, or a concept without one). */
export const NO_DEFINITION_TEXT = "No definition yet";

/** The text of an entry as the Glossary page shows it after the term. */
export const entryText = (e: Pick<GlossaryEntry, "lone" | "sentence" | "aliasOf">): string =>
  e.aliasOf !== undefined ? seeText(e.aliasOf) : e.lone ? NO_DEFINITION_TEXT : e.sentence;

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

/** All entries, one per (page, bold occurrence), sorted by term, then page order, then position. Concepts (defined or not) follow the pages. */
export function buildGlossary(pages: PageTerms[], concepts?: ConceptSource): GlossaryEntry[] {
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
  if (concepts) {
    // A page that defines the term in bold wins; a concept without a definition is a bare term.
    const taken = new Set(out.map((e) => e.term.toLowerCase()));
    for (const c of concepts.concepts) {
      const k = c.term.toLowerCase();
      if (taken.has(k)) continue;
      taken.add(k);
      out.push(...conceptEntries(c, concepts, pages.length));
    }
  }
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

/** What a term and its aliases share (one definition of it), within one book. */
const familyOf = (e: GlossaryEntry): string => `${e.fromBook?.root ?? ""}|${e.path}|${e.mainStart ?? e.start}`;

/**
 * Entries whose term, sentence or page title contains `filter` (case-insensitive), with the rest of their family: an alias
 * that matches brings its main term, and a main term that matches brings its aliases.
 */
export function filterGlossary(entries: GlossaryEntry[], filter: string): GlossaryEntry[] {
  const f = filter.trim().toLowerCase();
  if (!f) return entries;
  const hit = new Set(entries.filter((e) => [e.term, e.sentence, e.title].some((x) => x.toLowerCase().includes(f))).map(familyOf));
  return entries.filter((e) => hit.has(familyOf(e)));
}
