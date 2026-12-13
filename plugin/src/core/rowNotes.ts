// The notes a row's info marker carries (SPEC.md section 6g, "Row info marker"). Pure.

import type { CoveredBy } from "./databaseFolders";

export type RowNote = { kind: "database"; baseTitle: string } | { kind: "bookspace"; title: string };

function never(x: never): never {
  throw new Error(`Unhandled row note: ${JSON.stringify(x)}`);
}

export function noteText(n: RowNote): string {
  switch (n.kind) {
    case "database":
      return `Also in the ${n.baseTitle} database`;
    case "bookspace":
      return `In the ${n.title} Bookspace`;
    default:
      return never(n);
  }
}

/** Tooltip: one line per note. */
export const notesTitle = (notes: readonly RowNote[]): string => notes.map(noteText).join("\n");
/** Accessible name: the notes' texts in one sentence run. */
export const notesLabel = (notes: readonly RowNote[]): string => notes.map(noteText).join(". ");

/**
 * The notes of one row, database note first. `owner`: the root of the Bookspace that owns the
 * row's file (null: outside every Bookspace); a note is added when it is not this book's root.
 * `titleOf` gives a root's display title (null: unknown, no note).
 */
export function buildRowNotes(
  db: CoveredBy | null,
  owner: string | null,
  thisRoot: string,
  titleOf: (root: string) => string | null,
): RowNote[] {
  const notes: RowNote[] = [];
  if (db) notes.push({ kind: "database", baseTitle: db.baseTitle });
  if (owner !== null && owner !== thisRoot) {
    const title = titleOf(owner);
    if (title !== null) notes.push({ kind: "bookspace", title });
  }
  return notes;
}
