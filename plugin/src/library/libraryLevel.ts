import type { App } from "obsidian";
import { bookLabel, type LoadedBook } from "../vault/books";
import type { Pos } from "../panel/gestures/contextGesture";
import { navSettingsFor } from "../core/navSettings";
import { libraryGroups } from "./library";
import { openLibraryMenu } from "../panel/menus/libraryMenu";
import { renderLibrary } from "./libraryView";
import type { MenuHost } from "../panel/menus/menuHost";
import { applyHeaderMode, type HeaderEls } from "../panel/viewHeader";

export interface LibraryLevelIn {
  app: App;
  books: LoadedBook[];
  currentRoot: string | null;
  /** The Library's filter text (untrimmed). */
  filter: string;
  header: HeaderEls;
  body: HTMLElement;
  menuHost: MenuHost;
  lastScroll: () => number;
  onOpen: (root: string) => void;
}

/** Draw the Library (grouped, filtered book list). The header's filter input is left alone. */
export function renderLibraryLevel(i: LibraryLevelIn): void {
  applyHeaderMode(i.header, { title: "Bookspaces", showBack: false, showGear: false, placeholder: "Filter books…" });
  const infos = i.books.map((b) => ({ root: b.root, title: bookLabel(i.app, b), book: b.book }));
  const query = i.filter.trim();
  const items = libraryGroups(infos, query, i.currentRoot, navSettingsFor(i.app).get().pageCounts);
  renderLibrary(i.body, items, !!query, i.onOpen, {
    lastScroll: i.lastScroll,
    onMenu: (root: string, pos: Pos) => openLibraryMenu(i.menuHost, root, pos, () => i.onOpen(root)),
  });
}
