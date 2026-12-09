// The pages Related pages compares for one book: its own pages and those of each Bookspace it imports (SPEC 6m). Pure.

export interface CorpusGroup<T extends { path: string }> {
  /** Root folder of the book the pages belong to. */
  root: string;
  pages: T[];
}

export interface Corpus<T extends { path: string }> {
  /** Every page once, in group order (the first group's pages first). */
  pages: T[];
  /** Page path to the root of the book that holds it: the first group that lists it. */
  rootOf: Map<string, string>;
}

/** Join the groups' pages, a page listed twice (in two books or twice in one) kept once under the first group. */
export function buildCorpus<T extends { path: string }>(groups: readonly CorpusGroup<T>[]): Corpus<T> {
  const pages: T[] = [];
  const rootOf = new Map<string, string>();
  for (const g of groups) {
    for (const p of g.pages) {
      if (rootOf.has(p.path)) continue;
      rootOf.set(p.path, g.root);
      pages.push(p);
    }
  }
  return { pages, rootOf };
}
