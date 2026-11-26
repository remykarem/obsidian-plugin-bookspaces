// Listing the new pages in the book that lists the original page.

import type { App, TFile } from "obsidian";
import { walkEntries } from "../core/parser";
import { addSiblingsAfter } from "../edits/edits";
import { applyEdit, describeAt } from "../edits/guardedWrite";
import { loadBooks, writableBook, type LoadedBook } from "../vault/books";
import { makeResolver, owningRoot } from "../vault/vaultIndex";

export interface Listing {
  loaded: LoadedBook;
  /** 0-based line of the first entry that links to the page */
  line: number;
}

/** The first entry (in the book owning the page, else any book) that resolves to `path`. */
export async function findListing(app: App, path: string): Promise<Listing | null> {
  const books = await loadBooks(app);
  const owner = owningRoot(books.map((b) => b.root), path);
  const ordered = [...books.filter((b) => b.root === owner), ...books.filter((b) => b.root !== owner)];
  for (const loaded of ordered) {
    const resolver = makeResolver(app, loaded.manifest);
    let line: number | null = null;
    walkEntries(loaded.book.nodes, (e) => {
      if (line === null && e.target && e.target.kind !== "external" && resolver.resolve(e.target)?.path === path) line = e.line;
    });
    if (line !== null) return { loaded, line };
  }
  return null;
}

/** Add `links` after the listing, guarded against the book having changed. False if nothing was written. */
export async function insertLinks(app: App, listing: Listing, links: string[]): Promise<boolean> {
  const writable = writableBook(listing.loaded);
  if (!writable) return false;
  const { manifest, text } = writable;
  const expect = describeAt(text, listing.line);
  if (!expect) return false;
  const result = await applyEdit(app, manifest as TFile, listing.line, expect, (t) => addSiblingsAfter(t, listing.line, links));
  return result !== null;
}
