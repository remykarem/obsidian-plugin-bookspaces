import { Notice, type App, type TFile } from "obsidian";
import { setOption } from "./bookChrome";
import type { LoadedBook } from "../vault/books";
import type { DragWiring } from "./gestures/dragWiring";
import { activateEntry, openFile } from "./entryOpen";
import { openEntryMenu, openStructuralMenu, openUnsortedMenu } from "./menus/menus";
import type { MenuHost } from "./menus/menuHost";
import type { EntryRow, RowHost } from "./rowRenderer";
import type { CurrentRow, Selection } from "./selection";
import { progressFor } from "../progress/progressStore";
import { confirmResetProgress, markOpened } from "./progressActions";

/** The slice of the view the menu and row hosts delegate to (read live, not copied). */
export interface ViewOps {
  readonly app: App;
  readonly books: LoadedBook[];
  readonly collapsible: boolean;
  readonly drag: DragWiring;
  readonly lastScroll: number;
  current(): LoadedBook | undefined;
  writable(): LoadedBook | null;
  selection(): Selection | null;
  /** Select a Part, separator or stub row (null clears the selection). */
  selectRow(row: CurrentRow | null): void;
  setAll(target: "expanded" | "collapsed"): void;
  toggle(key: string): void;
  refreshSoon(): void;
  renamedPart(oldKey: string, newKey: string): void;
  addAtEnd(loaded: LoadedBook, what: "entry" | "part"): Promise<void>;
}

/** Open an entry and count a real page as read. Opening a page makes it the current row, so the selection goes. */
function openFromRow(v: ViewOps, row: EntryRow, manifest: TFile): void {
  v.selectRow(null);
  activateEntry(v.app, row, manifest);
  markOpened(v.app, v.current(), row);
}

const showProgressIn = (v: ViewOps): boolean => v.current()?.book.options.progress ?? true;

const isReadIn = (v: ViewOps, path: string): boolean => {
  const root = v.current()?.root;
  return root !== undefined && progressFor(v.app).isRead(root, path);
};

function setReadIn(v: ViewOps, path: string, read: boolean): void {
  const root = v.current()?.root;
  if (root === undefined) return;
  const store = progressFor(v.app);
  if (read) store.markRead(root, path);
  else store.markUnread(root, path);
}

const hasProgressIn = (v: ViewOps): boolean => {
  const root = v.current()?.root;
  return root !== undefined && progressFor(v.app).readPaths(root).size > 0;
};

/** A tap on a Part, separator or stub selects it; a missing link also says why it cannot open. */
function selectFromRow(v: ViewOps, row: CurrentRow): void {
  v.selectRow(row);
  if (row.kind === "entry" && row.stub === "missing" && !row.path) {
    new Notice(`"${row.label}" links to a page that doesn't exist. Fix the link in ${v.current()?.manifest.name ?? "BOOKSPACE.md"}.`);
  }
}

/** What the menu builders need from the view. */
export function makeMenuHost(v: ViewOps): MenuHost {
  return {
    get app() {
      return v.app; // read live: don't rely on it being set when the constructor runs
    },
    currentBook: () => v.current(),
    writable: () => v.writable(),
    selection: () => v.selection(),
    setAll: (t) => v.setAll(t),
    refreshSoon: () => v.refreshSoon(),
    renamedPart: (a, b) => v.renamedPart(a, b),
    openFile: (f) => openFile(v.app, f),
    activateEntry: (row, manifest) => openFromRow(v, row, manifest),
    showProgress: () => showProgressIn(v),
    isRead: (path) => isReadIn(v, path),
    setRead: (path, read) => setReadIn(v, path, read),
    hasProgress: () => hasProgressIn(v),
    resetProgress: () => confirmResetProgress(v.app, v.current()),
    addAtEnd: (loaded, what) => v.addAtEnd(loaded, what),
    setOption: (manifest, values) => setOption(v.app, v.books, manifest, values),
  };
}

/** What the row builders need from the view (`collapsible` is read live). */
export function makeRowHost(v: ViewOps, menuHost: MenuHost): RowHost {
  return {
    get app() {
      return v.app;
    },
    get collapsible() {
      return v.collapsible;
    },
    get drag() {
      return v.drag.api();
    },
    lastScroll: () => v.lastScroll,
    toggle: (key) => v.toggle(key),
    selection: () => v.selection(),
    selectRow: (row) => selectFromRow(v, row),
    showProgress: () => showProgressIn(v),
    isRead: (path) => isReadIn(v, path),
    activateEntry: (row, manifest) => openFromRow(v, row, manifest),
    openFile: (f) => openFile(v.app, f),
    openEntryMenu: (row, pos) => openEntryMenu(menuHost, row, pos),
    openStructuralMenu: (row, pos) => openStructuralMenu(menuHost, row, pos),
    openUnsortedMenu: (f, pos) => openUnsortedMenu(menuHost, f, pos),
  };
}
