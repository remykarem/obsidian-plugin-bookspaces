import { setIcon } from "obsidian";
import { attachContext, type Pos } from "./contextGesture";
import type { LibraryGroup, LibraryItem } from "./library";

/** Right-click / long-press on a book row. */
export interface LibraryMenu {
  lastScroll: () => number;
  onMenu: (root: string, pos: Pos) => void;
}

/** Draw the Library rows into `body`. A row tap opens that book. */
export function renderLibrary(
  body: HTMLElement,
  groups: LibraryGroup[],
  filtered: boolean,
  onOpen: (root: string) => void,
  menu: LibraryMenu,
): void {
  body.empty();
  body.removeClass("syllabus-flat");
  const list = body.createDiv({ cls: "syllabus-list syllabus-library" });
  for (const group of groups) {
    if (group.header !== null) list.createDiv({ cls: "syllabus-library-header", text: group.header });
    for (const item of group.items) renderBook(list, item, onOpen, menu);
  }
  if (!groups.length && filtered) list.createDiv({ cls: "syllabus-hint", text: "No matching books." });
}

function renderBook(list: HTMLElement, item: LibraryItem, onOpen: (root: string) => void, menu: LibraryMenu): void {
    const row = list.createDiv({
      cls: "syllabus-book" + (item.pinned ? " is-last" : ""),
      attr: { role: "button", tabindex: "0" },
    });
    const text = row.createDiv({ cls: "syllabus-book-text" });
    text.createDiv({ cls: "syllabus-book-title", text: item.title });
    text.createDiv({ cls: "syllabus-book-hint", text: item.hint });
    if (item.pinned) {
      const pin = row.createDiv({ cls: "syllabus-book-pin", attr: { "aria-label": "Last opened" } });
      setIcon(pin, "pin");
    }
    attachContext(row, (pos) => menu.onMenu(item.root, pos), { lastScroll: menu.lastScroll });
    row.addEventListener("click", () => onOpen(item.root));
    row.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") onOpen(item.root);
    });
  }
