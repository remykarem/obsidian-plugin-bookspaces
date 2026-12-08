// "Create page" on a concept: make a page from it, put it in the book, then drop the concept (it is no longer loose).

import { Notice, TFile, type App } from "obsidian";
import { openFromGeneratedView } from "../glossary";
import { writableBook, type LoadedBook } from "../vault/books";
import { CONCEPTS_NAME } from "../core/manifestName";
import { deleteConceptIn } from "./conceptsIo";
import type { ConceptRow } from "./conceptsModel";

export const CREATE_PAGE_TITLE = "Create page";
export const CREATE_PAGE_ICON = "file-plus";

/** A place in the book, as the "Place under…" picker returns it; `line` null is the end of the book. */
export interface PlaceChoice {
  line: number | null;
  type?: "part" | "entry";
  title?: string;
  raw?: string;
}

/** What the panel side supplies (`bookCreation/conceptPageDeps.ts`), so concepts/ does not import it. */
export interface ConceptPageDeps {
  confirm(heading: string, message: string, action: string): Promise<boolean>;
  /** The location picker; null when cancelled. */
  pickPlace(loaded: LoadedBook, manifestText: string): Promise<PlaceChoice | null>;
  /** Add the stub at the place and create its page in the folder the book's new-page rule gives; null (with a Notice) on failure. */
  createStubPage(loaded: LoadedBook, place: PlaceChoice, title: string): Promise<TFile | null>;
}

/** The page's text: the heading, then the head as the concept line stores it (`**term**`, with its aliases if it has any) and the definition ("?" without one). */
export const conceptPageText = (term: string, definition: string, head = `**${term}**`): string => `# ${term}\n\n${head} — ${definition || "?"}\n`;

export async function createConceptPage(app: App, deps: ConceptPageDeps, loaded: LoadedBook | undefined, row: ConceptRow, done: () => void): Promise<void> {
  const book = writableBook(loaded);
  if (!book) return;
  const { concept: c, coveredBy } = row;
  if (coveredBy && !(await deps.confirm(CREATE_PAGE_TITLE, `${coveredBy.title} already defines this term.`, "Continue"))) return;
  let manifestText: string;
  try {
    manifestText = await app.vault.read(book.manifest);
  } catch (e) {
    new Notice(`Couldn't read ${book.manifest.name}: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  const place = await deps.pickPlace(book, manifestText);
  if (!place) return;
  const file = await deps.createStubPage(book, place, c.term);
  if (!file) return; // the concept stays
  const text = conceptPageText(c.term, c.definition, c.head);
  try {
    await app.vault.process(file, () => text);
  } catch (e) {
    new Notice(`The page was created but its text could not be written: ${e instanceof Error ? e.message : String(e)}. The concept was kept.`);
    return;
  }
  const removed = await deleteConceptIn(app, book.root, c.line, { term: c.term, definition: c.definition });
  if (!removed) new Notice(`The page was created, but the concept could not be removed from ${CONCEPTS_NAME}.`);
  done();
  const last = text.replace(/\n$/, "").split("\n");
  const line = last.length - 1;
  const at = { line, ch: last[line].length };
  await openFromGeneratedView(app, file, { line, cursor: { from: at, to: at } }, { mode: "source" });
}
