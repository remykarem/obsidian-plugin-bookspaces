// Term aliases tests: a book from page texts, as the Glossary builds it, and the BookTerms the marks and panel read.
import { extractTerms } from "../../src/glossary/glossaryExtract";
import { buildGlossary, type GlossaryEntry } from "../../src/glossary/glossary";
import { mergeEntries } from "../../src/glossary/importedTerms";
import { buildMatcher } from "../../src/core/termMatcher";
import type { BookTerms } from "../../src/termMarks/termSource";
import type { Concept } from "../../src/core/concepts";

/** The entries of a book whose pages are `pages` (path to text), in page order, as `buildGlossary` sorts them. */
export function bookEntries(pages: Record<string, string>, concepts?: Concept[]): GlossaryEntry[] {
  const list = Object.entries(pages).map(([path, text]) => ({ path, title: path.replace(/\.md$/, ""), terms: extractTerms(text) }));
  return buildGlossary(list, concepts ? { path: "Concepts.md", title: "Concepts", concepts } : undefined);
}

/** BookTerms over entries (own book first, then imported lists), as `TermSource.build` makes them. */
export function termsOf(own: GlossaryEntry[], imported: GlossaryEntry[][] = [], root = "Guide"): BookTerms {
  const entries = mergeEntries(own, imported);
  const all = new Map<string, GlossaryEntry[]>();
  for (const e of entries) all.set(e.term.toLowerCase(), [...(all.get(e.term.toLowerCase()) ?? []), e]);
  return {
    root,
    matcher: buildMatcher(entries.map((e) => e.term))!,
    entryOf: (k) => all.get(k)?.[0],
    entriesOf: (k) => all.get(k) ?? [],
    definedOn: (p) => new Set([...all].filter(([, es]) => es.some((e) => e.path === p)).map(([k]) => k)),
  };
}
