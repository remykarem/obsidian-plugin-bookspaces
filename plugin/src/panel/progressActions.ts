import type { App } from "obsidian";
import { bookLabel, type LoadedBook } from "../vault/books";
import { progressFor } from "../progress/progressStore";
import { confirmDialog } from "./menus/dialogs";
import type { EntryRow } from "./rowRenderer";

/** An entry of the book on show was opened from its row: a real Markdown page counts as read (a file of another type does not). */
export function markOpened(app: App, loaded: LoadedBook | undefined, row: EntryRow): void {
  if (loaded && row.path && !row.ext) progressFor(app).markRead(loaded.root, row.path);
}

/** "Mark bookspace as unread": after a confirm, forget everything read in this book. */
export async function confirmResetProgress(app: App, loaded: LoadedBook | undefined): Promise<void> {
  if (!loaded) return;
  const ok = await confirmDialog(
    app,
    "Mark bookspace as unread",
    `Forget every page you have read in "${bookLabel(app, loaded)}"? Your notes are not touched.`,
    "Mark as unread",
  );
  if (ok) progressFor(app).reset(loaded.root);
}
