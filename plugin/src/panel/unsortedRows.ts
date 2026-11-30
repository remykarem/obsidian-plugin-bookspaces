import { TFile, type App } from "obsidian";
import { groupUnsorted, type UnsortedItem } from "../core/databaseFolders";
import { referencedPaths } from "../core/model";
import type { LoadedBook } from "../vault/books";
import { bookDatabaseFolders, bookPages, makeResolver, pageTitle, unsortedTitle } from "../vault/vaultIndex";
import type { UnsortedRow } from "./rowRenderer";

function toRow(app: App, root: string, it: UnsortedItem): UnsortedRow | null {
  const path = it.kind === "page" ? it.path : it.base;
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return null;
  if (it.kind === "page") return { file, title: pageTitle(app, file), ext: null };
  return { file, title: unsortedTitle(app, file, root), ext: file.extension.toLowerCase() };
}

/**
 * The Unsorted group of a book: pages the manifest doesn't list, with each database folder's
 * unlisted pages collapsed into one row for the folder (opening its `.base`).
 */
export function unsortedRows(app: App, loaded: LoadedBook, allRoots: string[]): UnsortedRow[] {
  const { manifest, root, book } = loaded;
  const listed = referencedPaths(book, makeResolver(app, manifest));
  const pages = bookPages(app, root, allRoots, book.options.exclude).map((f) => f.path);
  const dbs = bookDatabaseFolders(app, root, allRoots, book.options.exclude);
  const rows: UnsortedRow[] = [];
  for (const it of groupUnsorted(pages, dbs, listed)) {
    const row = toRow(app, root, it);
    if (row) rows.push(row);
  }
  return rows;
}
