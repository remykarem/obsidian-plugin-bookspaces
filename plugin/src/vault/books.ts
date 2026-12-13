import { Notice, type App, type TFile } from "obsidian";
import { resolveImports } from "../core/importBookspaces";
import { parseBookspace, type Book } from "../core/parser";
import { findManifests, rootOf } from "./vaultIndex";

/** Highest BOOKSPACE.md format version this plugin can write. */
export const SUPPORTED_VERSION = 1;

export interface LoadedBook {
  manifest: TFile;
  root: string;
  book: Book;
  /** The BOOKSPACE.md text this was parsed from (rows record their exact source line for edit guards). */
  text: string;
  /** Root folders of the Bookspaces this book imports (glossary terms and Related pages), resolved: only known books other than itself, each once (`bookspaceImports`). */
  imports: string[];
}

const lastLoaded = new WeakMap<App, LoadedBook[]>();

/** The books as of the last `loadBooks`, for synchronous callers (menus). Empty before the first load. */
export const loadedBooksNow = (app: App): LoadedBook[] => lastLoaded.get(app) ?? [];

export async function loadBooks(app: App): Promise<LoadedBook[]> {
  const manifests = findManifests(app);
  const books = await Promise.all(
    manifests.map(async (manifest) => {
      const text = await app.vault.cachedRead(manifest);
      return { manifest, root: rootOf(manifest), book: parseBookspace(text), text, imports: [] as string[] };
    }),
  );
  const roots = books.map((b) => b.root);
  for (const b of books) {
    const { roots: imports, warnings } = resolveImports(b.root, b.book.options.imports, roots);
    b.imports = imports;
    b.book.warnings.push(...warnings);
  }
  lastLoaded.set(app, books);
  return books;
}

/** The book if this plugin may write it; otherwise a Notice explains and null is returned. */
/** Whether the plugin may edit this book (false for a newer format version). Silent. */
export const isWritable = (loaded: LoadedBook | null | undefined): loaded is LoadedBook =>
  !!loaded && loaded.book.options.version <= SUPPORTED_VERSION;

/** The Bookspaces a Part can be moved to from `source`: every other one this plugin may write (not a newer format version). */
export const otherWritableBooks = (books: LoadedBook[], source: LoadedBook): LoadedBook[] =>
  books.filter((b) => b.root !== source.root && isWritable(b));

export function writableBook(loaded: LoadedBook | undefined): LoadedBook | null {
  if (!loaded) return null;
  if (!isWritable(loaded)) {
    new Notice("This book uses a newer format version than this plugin supports, so it is read-only.");
    return null;
  }
  return loaded;
}

export function bookLabel(app: App, b: LoadedBook): string {
  return b.book.options.title ?? (b.root ? b.root.split("/").pop()! : app.vault.getName());
}

/** The book to start a dialog on: the one that owns the active page, else the only book, else none (the dropdown asks). */
export function defaultRoot(books: LoadedBook[], active: string | null): string | null {
  const owner = active === null ? null : books.filter((b) => b.root === "" || active.startsWith(b.root + "/")).sort((a, b) => b.root.length - a.root.length)[0];
  if (owner) return owner.root;
  return books.length === 1 ? books[0].root : null;
}

/** Books by name, for a dropdown. */
export const byName = (app: App, books: LoadedBook[]): LoadedBook[] =>
  [...books].sort((a, b) => bookLabel(app, a).localeCompare(bookLabel(app, b)) || a.root.localeCompare(b.root));
