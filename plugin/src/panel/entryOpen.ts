import { Notice, Platform, TFile, type App } from "obsidian";
import { addEntry, insertPart } from "../edits/edits";
import { applyEdit } from "../edits/guardedWrite";
import { promptText } from "./menus/dialogs";
import type { LoadedBook } from "../vault/books";
import type { EntryRow } from "./rowRenderer";

/** Open a page in the main pane (and close the drawer on a phone). */
export async function openFile(app: App, file: TFile, eState?: Record<string, unknown>): Promise<void> {
  await app.workspace.getLeaf(false).openFile(file, eState ? { eState } : undefined);
  if (Platform.isPhone) app.workspace.leftSplit.collapse();
}

/** A tap on an entry: open its link or page, or explain why there is nothing to open. */
export function activateEntry(app: App, row: EntryRow, manifest: TFile): void {
  if (row.href) {
    window.open(row.href, "_blank");
    return;
  }
  if (row.path) {
    const f = app.vault.getAbstractFileByPath(row.path);
    if (f instanceof TFile) void openFile(app, f);
    return;
  }
  if (row.stub === "missing") {
    new Notice(`"${row.label}" links to a page that doesn't exist. Fix the link in ${manifest.name}.`);
  } else {
    new Notice(`"${row.label}" is a stub. Creating pages from stubs comes with edit mode.`);
  }
}

/** Ask for a title and add an entry or part at the end of the book. False if cancelled. */
export async function addAtEnd(app: App, loaded: LoadedBook, what: "entry" | "part"): Promise<boolean> {
  const title = await promptText(app, what === "entry" ? "New entry" : "New part", "Title");
  if (!title) return false;
  await applyEdit(app, loaded.manifest, null, null, (t) =>
    what === "entry" ? addEntry(t, title, null, "sibling-after") : insertPart(t, title, Number.MAX_SAFE_INTEGER),
  );
  return true;
}
