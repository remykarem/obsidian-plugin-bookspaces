import { TFile, type App } from "obsidian";
import { parseBookspace } from "../core/parser";
import { buildRows } from "../core/model";
import { isWritable, loadedBooksNow, otherWritableBooks, type LoadedBook } from "../vault/books";
import { makeDisplayTitle, makeResolver } from "../vault/vaultIndex";
import { entryActions } from "./menus/entryActions";
import type { ToolbarId, ToolbarState } from "./entryToolbar";
import type { Pos } from "./gestures/contextGesture";
import { openEntryMenu, openStructuralMenu } from "./menus/menus";
import { runEntryAction } from "./menus/entryFlows";
import type { MenuHost } from "./menus/menuHost";
import { selectionHolds, type CurrentRow, type Selection } from "./selection";

export interface CurrentEntry {
  /** The row the toolbar acts on (the selected Part, separator or stub, else the entry of the open page), or null (the add actions then work at the end of the book). */
  row: CurrentRow | null;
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

/** The manifest text and the current row: the selected row if it is still there, else the entry the open page is. Null when the book is not writable. */
export async function currentEntry(app: App, loaded: LoadedBook | null | undefined, sel: Selection | null = null): Promise<CurrentEntry | null> {
  if (!isWritable(loaded)) return null;
  const text = await app.vault.read(loaded.manifest);
  const path = openPagePath(app);
  const keep = !!sel && selectionHolds(text, sel);
  if (!path && !keep) return { row: null, text };
  const state = { mode: "expanded" as const, toggled: new Set<string>(), filter: "", activePath: path };
  const rows = buildRows(parseBookspace(text), makeResolver(app, loaded.manifest), state, makeDisplayTitle(app, loaded.manifest));
  const chosen = keep ? rows.find((r) => r.line === sel!.line && r.kind === sel!.expect.type) : undefined;
  return { row: chosen ?? rows.find((r) => r.kind === "entry" && r.active) ?? null, text };
}

/** Is there another Bookspace a Part of this one could move to? */
const canMovePart = (app: App, loaded: LoadedBook): boolean => otherWritableBooks(loadedBooksNow(app), loaded).length > 0;

/** What the toolbar offers now; null for a read-only book (all disabled). "More actions" needs a current row. */
export async function toolbarActions(app: App, loaded: LoadedBook | null | undefined, sel: Selection | null = null): Promise<ToolbarState[] | null> {
  const cur = await currentEntry(app, loaded, sel);
  if (!cur) return null;
  return [...entryActions(cur.row, cur.text, true, !!loaded && canMovePart(app, loaded)), { id: "more" as const, label: "More actions", enabled: !!cur.row }];
}

/** A toolbar click: the same flow as the menu item with that action; "more" opens the current row's whole menu. */
export async function runToolbarAction(host: MenuHost, id: ToolbarId, pos: Pos): Promise<void> {
  const loaded = host.writable();
  const cur = await currentEntry(host.app, loaded, host.selection());
  if (id === "more") return cur?.row ? openRowMenu(host, cur.row, pos) : undefined;
  const action = cur && entryActions(cur.row, cur.text, true, !!loaded && canMovePart(host.app, loaded)).find((a) => a.id === id);
  if (loaded && cur && action?.enabled) runEntryAction({ host, loaded, row: cur.row, text: cur.text, ownPage: true }, id);
}

const openRowMenu = (host: MenuHost, row: CurrentRow, pos: Pos): Promise<void> =>
  row.kind === "entry" ? openEntryMenu(host, row, pos) : openStructuralMenu(host, row, pos);
