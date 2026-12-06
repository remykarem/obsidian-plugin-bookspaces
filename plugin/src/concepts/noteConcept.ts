// "Add to concepts" for a note: which books it belongs to, the menu item, and the flow that opens the dialog prefilled.

import { Notice, TFile, type App } from "obsidian";
import { conceptFromNote } from "../core/conceptFromNote";
import { isBookFile } from "../core/manifestName";
import { pagePaths } from "../core/model";
import { loadBooks, loadedBooksNow, type LoadedBook } from "../vault/books";
import { bookPages, makeResolver } from "../vault/vaultIndex";
import { openConceptDialog } from "./conceptsModal";

/** The one icon of the item: the concepts feature's. */
export const NOTE_CONCEPT_ICON = "lightbulb";
export const NOTE_CONCEPT_TITLE = "Add to concepts";

const isNote = (path: string): boolean => path.toLowerCase().endsWith(".md") && !isBookFile(path.split("/").pop()!);

/** The books a note belongs to: those that list it as a page, and the one whose folder holds it (Unsorted). */
export function booksOfNote(app: App, books: LoadedBook[], path: string): LoadedBook[] {
  if (!isNote(path)) return [];
  const roots = books.map((b) => b.root);
  return books.filter(
    (b) =>
      pagePaths(b.book, makeResolver(app, b.manifest)).has(path) ||
      bookPages(app, b.root, roots, b.book.options.exclude).some((f) => f.path === path),
  );
}

export interface NoteConceptItem {
  title: string;
  icon: string;
  run(): void;
}

/** The item for the note at `path`, or null when it is not a note of a book. Uses the books as last loaded (a menu cannot wait). */
export function noteConceptItem(app: App, path: string): NoteConceptItem | null {
  if (!booksOfNote(app, loadedBooksNow(app), path).length) return null;
  return { title: NOTE_CONCEPT_TITLE, icon: NOTE_CONCEPT_ICON, run: () => void addNoteToConcepts(app, path) };
}

/** Open the Add concept dialog with the note's term and definition; the book is preselected when the note is in exactly one. */
export async function addNoteToConcepts(app: App, path: string): Promise<void> {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) {
    new Notice("Couldn't find that page.");
    return;
  }
  let text: string;
  try {
    text = await app.vault.read(file);
  } catch (e) {
    new Notice(`Couldn't read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  const books = await loadBooks(app);
  const owners = booksOfNote(app, books, path);
  const { term, definition } = conceptFromNote(text, file.basename);
  openConceptDialog(app, books, { root: owners.length === 1 ? owners[0].root : null, term, definition });
}
