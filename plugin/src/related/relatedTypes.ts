// What the Related pages block shows, as plain data (the model makes it, the block draws it).

export interface RelatedRow {
  path: string;
  title: string;
  /** Shared terms as the glossary spells them, rarest first. */
  shared: string[];
  /** The current page links to this page, or this page links to it. */
  linked: boolean;
  /** Cosine similarity plus the small boosts (can pass 1); shown as a percentage. */
  score: number;
}

export type RelatedSnapshot =
  /** Nothing is drawn: the page is outside any book, is not a page, or the book's option is off. */
  | { kind: "hidden" }
  /** The glossary (the term list) is still being read. */
  | { kind: "waiting" }
  /** The pages are being counted. */
  | { kind: "indexing"; done: number; total: number }
  | { kind: "ready"; rows: RelatedRow[] };
