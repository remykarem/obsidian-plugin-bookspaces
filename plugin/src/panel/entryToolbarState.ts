import { TFile, type App } from "obsidian";
import { parseBookspace } from "../core/parser";
import { buildRows } from "../core/model";
import { isWritable, type LoadedBook } from "../vault/books";
import { makeDisplayTitle, makeResolver } from "../vault/vaultIndex";
import { entryActions, type EntryAction, type EntryActionId } from "./menus/entryActions";
import { runEntryAction } from "./menus/entryFlows";
import type { MenuHost } from "./menus/menuHost";
import type { EntryRow } from "./rowRenderer";

export interface CurrentEntry {
  /** The entry of the book the open page is, or null (the add actions then work at the end of the book). */
  row: EntryRow | null;
  text: string;
}

/**
 * The path of the file open in the most recent main-area leaf, of any type (a page, a `.base`, a PDF,
 * a canvas), so focusing the sidebar keeps it. A Glossary, Tags or Page glossary tab has no file: null.
 */
export function openPagePath(app: App): string | null {
  const file = (app.workspace.getMostRecentLeaf()?.view as { file?: unknown } | undefined)?.file;
  return file instanceof TFile ? file.path : null;
}

/** The manifest text and the entry the open page is in it. Null when the book is not writable. */
export async function currentEntry(app: App, loaded: LoadedBook | null | undefined): Promise<CurrentEntry | null> {
  if (!isWritable(loaded)) return null;
  const text = await app.vault.read(loaded.manifest);
  const path = openPagePath(app);
  if (!path) return { row: null, text };
  const state = { mode: "expanded" as const, toggled: new Set<string>(), filter: "", activePath: path };
  const rows = buildRows(parseBookspace(text), makeResolver(app, loaded.manifest), state, makeDisplayTitle(app, loaded.manifest));
  return { row: rows.find((r): r is EntryRow => r.kind === "entry" && r.active) ?? null, text };
}

/** What the toolbar offers now; null for a read-only book (all disabled). */
export async function toolbarActions(app: App, loaded: LoadedBook | null | undefined): Promise<EntryAction[] | null> {
  const cur = await currentEntry(app, loaded);
  return cur ? entryActions(cur.row, cur.text) : null;
}

/** A toolbar click: the same flow as the entry menu item with that action. */
export async function runToolbarAction(host: MenuHost, id: EntryActionId): Promise<void> {
  const loaded = host.writable();
  const cur = await currentEntry(host.app, loaded);
  const action = cur && entryActions(cur.row, cur.text).find((a) => a.id === id);
  if (loaded && cur && action?.enabled) runEntryAction({ host, loaded, row: cur.row, text: cur.text }, id);
}
