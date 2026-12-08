// Imported glossary (SPEC 6k): tagging the terms of another book, and the one place that says which line wins when both
// books define a term. Pure.

import type { LoadedBook } from "../vault/books";
import { isAlias, type GlossaryEntry, type ImportedFrom } from "./glossary";

/** The books `loaded` imports, as loaded books, in import order (`loaded.imports` is already resolved: known, not itself, once each). Never follows their own imports. */
export function importedBooks(loaded: Pick<LoadedBook, "imports">, books: LoadedBook[]): LoadedBook[] {
  return loaded.imports.flatMap((root) => books.filter((b) => b.root === root));
}

/** Mark lines as coming from another book. */
export const tagImported = (entries: GlossaryEntry[], from: ImportedFrom): GlossaryEntry[] => entries.map((e) => ({ ...e, fromBook: from }));

/**
 * All the lines of a book's terms: its own first, then each imported book's in import order. Precedence lives here: a
 * term's first line is what its underline, tooltip and icon use, so the book being read wins over an imported book,
 * and an earlier import over a later one. Every line stays listed. Within one book a term's own definition comes before
 * an alias of that spelling (a form that is also another term's alias); otherwise the first alias in book order wins (SPEC 6l).
 */
export const mergeEntries = (own: GlossaryEntry[], imported: GlossaryEntry[][]): GlossaryEntry[] => {
  const mainsFirst = (es: GlossaryEntry[]) => [...es.filter((e) => !isAlias(e)), ...es.filter(isAlias)];
  return [...mainsFirst(own), ...imported.flatMap(mainsFirst)];
};

/** The book a line belongs to, given the book being read. */
export const bookOf = (e: Pick<GlossaryEntry, "fromBook">, ownRoot: string): string => e.fromBook?.root ?? ownRoot;

export interface MentionedPage {
  path: string;
  title: string;
}

/** An imported line plus the pages of the importing book that mention its term. */
export interface MentionedEntry extends GlossaryEntry {
  pages: MentionedPage[];
}

/** The lines whose term some page mentions, each with those pages in book order. `keysByPage`: page path to the term keys it mentions. */
export function withMentions(entries: GlossaryEntry[], keysByPage: Map<string, Set<string>>, pages: MentionedPage[]): MentionedEntry[] {
  const out: MentionedEntry[] = [];
  for (const e of entries) {
    const key = e.term.toLowerCase();
    const where = pages.filter((p) => keysByPage.get(p.path)?.has(key));
    if (where.length) out.push({ ...e, pages: where });
  }
  return out;
}
