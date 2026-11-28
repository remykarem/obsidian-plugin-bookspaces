import { MarkdownView, type App } from "obsidian";
import { parseBookspace } from "../core/parser";
import { buildRows } from "../core/model";
import { isWritable, type LoadedBook } from "../vault/books";
import { makeDisplayTitle, makeResolver } from "../vault/vaultIndex";
import { entryActions, type EntryAction, type EntryActionId } from "./menus/entryActions";
import { runEntryMenuItem } from "./menus/menus";
import type { MenuHost } from "./menus/menuHost";
import type { EntryRow } from "./rowRenderer";

export interface CurrentEntry {
  row: EntryRow;
  text: string;
}

/**
 * The path of the page open in the editor. Read from the most recent main-area leaf, so focusing
 * the sidebar keeps it, while a Glossary, Tags or Page glossary tab (no file) or a non-Markdown view gives null.
 */
export function openPagePath(app: App): string | null {
  const view = app.workspace.getMostRecentLeaf()?.view;
  return view instanceof MarkdownView ? (view.file?.path ?? null) : null;
}

/** The entry of this book that the open page is, with the manifest text its line numbers belong to. */
export async function currentEntry(app: App, loaded: LoadedBook | null | undefined): Promise<CurrentEntry | null> {
  const path = openPagePath(app);
  if (!path || !isWritable(loaded)) return null;
  const text = await app.vault.read(loaded.manifest);
  const state = { mode: "expanded" as const, toggled: new Set<string>(), filter: "", activePath: path };
  const rows = buildRows(parseBookspace(text), makeResolver(app, loaded.manifest), state, makeDisplayTitle(app, loaded.manifest));
  const row = rows.find((r): r is EntryRow => r.kind === "entry" && r.active);
  return row ? { row, text } : null;
}

/** What the toolbar offers now; null when nothing is current (all disabled). */
export async function toolbarActions(app: App, loaded: LoadedBook | null | undefined): Promise<EntryAction[] | null> {
  const cur = await currentEntry(app, loaded);
  return cur ? entryActions(cur.row, cur.text) : null;
}

/** A toolbar click: the same flow as the entry menu item with that label. */
export async function runToolbarAction(host: MenuHost, id: EntryActionId): Promise<void> {
  const loaded = host.writable();
  const cur = await currentEntry(host.app, loaded);
  const action = cur && entryActions(cur.row, cur.text).find((a) => a.id === id);
  if (loaded && cur && action?.enabled) runEntryMenuItem(host, loaded, cur.row, cur.text, action.label);
}
