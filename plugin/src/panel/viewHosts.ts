import type { App } from "obsidian";
import { setOption } from "./bookChrome";
import type { LoadedBook } from "../vault/books";
import type { DragWiring } from "./gestures/dragWiring";
import { activateEntry, openFile } from "./entryOpen";
import { openEntryMenu, openStructuralMenu, openUnsortedMenu } from "./menus/menus";
import type { MenuHost } from "./menus/menuHost";
import type { RowHost } from "./rowRenderer";

/** The slice of the view the menu and row hosts delegate to (read live, not copied). */
export interface ViewOps {
  readonly app: App;
  readonly books: LoadedBook[];
  readonly collapsible: boolean;
  readonly drag: DragWiring;
  readonly lastScroll: number;
  current(): LoadedBook | undefined;
  writable(): LoadedBook | null;
  setAll(target: "expanded" | "collapsed"): void;
  toggle(key: string): void;
  refreshSoon(): void;
  renamedPart(oldKey: string, newKey: string): void;
  addAtEnd(loaded: LoadedBook, what: "entry" | "part"): Promise<void>;
}

/** What the menu builders need from the view. */
export function makeMenuHost(v: ViewOps): MenuHost {
  return {
    get app() {
      return v.app; // read live: don't rely on it being set when the constructor runs
    },
    currentBook: () => v.current(),
    writable: () => v.writable(),
    setAll: (t) => v.setAll(t),
    refreshSoon: () => v.refreshSoon(),
    renamedPart: (a, b) => v.renamedPart(a, b),
    openFile: (f) => openFile(v.app, f),
    activateEntry: (row, manifest) => activateEntry(v.app, row, manifest),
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
    activateEntry: (row, manifest) => activateEntry(v.app, row, manifest),
    openFile: (f) => openFile(v.app, f),
    openEntryMenu: (row, pos) => openEntryMenu(menuHost, row, pos),
    openStructuralMenu: (row, pos) => openStructuralMenu(menuHost, row, pos),
    openUnsortedMenu: (f, pos) => openUnsortedMenu(menuHost, f, pos),
  };
}
