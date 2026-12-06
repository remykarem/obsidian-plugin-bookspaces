// "Mark page as read / unread" in a note's three-dots menu (the `file-menu` event, source "more-options").

import { TFile, type App, type Menu, type Plugin } from "obsidian";
import { pagePaths } from "../core/model";
import { loadBooks, loadedBooksNow } from "../vault/books";
import { MANIFEST_NAME, isBookFile, makeResolver, owningRoot } from "../vault/vaultIndex";
import { noteConceptItem } from "../concepts";
import { progressFor } from "../progress/progressStore";

export interface NoteProgressItem {
  title: string;
  toggle(): void;
}

/**
 * The item for `path`, or null: the page must be listed by an entry of the book that owns it, and that
 * book must show reading progress. Uses the books as last loaded (a menu cannot wait).
 */
export function noteProgressItem(app: App, path: string): NoteProgressItem | null {
  const books = loadedBooksNow(app);
  const root = owningRoot(books.map((b) => b.root), path);
  const loaded = root === null ? undefined : books.find((b) => b.root === root);
  if (!loaded || !loaded.book.options.progress) return null;
  if (!pagePaths(loaded.book, makeResolver(app, loaded.manifest)).has(path)) return null;
  const store = progressFor(app);
  const read = store.isRead(loaded.root, path);
  return {
    title: read ? "Mark page as unread" : "Mark page as read",
    toggle: () => (read ? store.markUnread(loaded.root, path) : store.markRead(loaded.root, path)),
  };
}

/** Add the item to the note's more-options menu. Other menus (explorer, tab header) are left alone. */
export function addNoteProgressItem(app: App, menu: Menu, source: string, file: unknown): void {
  if (source !== "more-options" || !(file instanceof TFile) || isBookFile(file.name)) return;
  const it = noteProgressItem(app, file.path);
  if (!it) return;
  menu.addItem((i) => i.setTitle(it.title).setIcon("check-circle").onClick(it.toggle));
}

const CONCEPT_SOURCES = ["more-options", "file-explorer-context-menu"];

/** "Add to concepts" in the note's more-options menu and the file explorer's right-click menu. */
export function addNoteConceptItem(app: App, menu: Menu, source: string, file: unknown): void {
  if (!CONCEPT_SOURCES.includes(source) || !(file instanceof TFile)) return;
  const it = noteConceptItem(app, file.path);
  if (it) menu.addItem((i) => i.setTitle(it.title).setIcon(it.icon).onClick(it.run));
}

export function registerNoteProgressMenu(plugin: Plugin): void {
  const { app } = plugin;
  const prime = () => void loadBooks(app);
  app.workspace.onLayoutReady(prime);
  plugin.registerEvent(
    app.metadataCache.on("changed", (f) => {
      if (f.name === MANIFEST_NAME) prime();
    }),
  );
  plugin.registerEvent(app.vault.on("delete", (f) => f.name === MANIFEST_NAME && prime()));
  plugin.registerEvent(app.vault.on("rename", prime));
  plugin.registerEvent(
    app.workspace.on("file-menu", (menu, file, source) => {
      addNoteProgressItem(app, menu, source, file);
      addNoteConceptItem(app, menu, source, file);
    }),
  );
}
