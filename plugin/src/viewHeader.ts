import { setIcon } from "obsidian";
import type { LoadedBook } from "./books";

export interface HeaderEls {
  headerEl: HTMLElement;
  switcherEl: HTMLElement;
  clearBtn: HTMLElement;
  filterInput: HTMLInputElement;
}

export interface HeaderHandlers {
  onGear(ev: MouseEvent): void;
  onFilter(value: string): void;
  /** Clear the filter; `refocus` puts the cursor back in the input. */
  onClear(refocus: boolean): void;
}

/** Build the header: book switcher slot, gear button and filter box. */
export function buildHeader(root: HTMLElement, h: HeaderHandlers): HeaderEls {
  const headerEl = root.createDiv({ cls: "syllabus-header" });
  const top = headerEl.createDiv({ cls: "syllabus-header-top" });
  const switcherEl = top.createDiv({ cls: "syllabus-switcher-wrap" });
  const gear = top.createDiv({
    cls: "clickable-icon syllabus-options-btn",
    attr: { "aria-label": "Book options", role: "button" },
  });
  setIcon(gear, "settings");
  gear.addEventListener("click", (ev) => h.onGear(ev));

  // The filter input is created once. Rebuilding it while typing would drop focus
  // (and dismiss the phone keyboard).
  const wrap = headerEl.createDiv({ cls: "syllabus-filter-wrap" });
  const filterInput = wrap.createEl("input", {
    cls: "syllabus-filter",
    attr: { type: "search", placeholder: "Filter…", spellcheck: "false", enterkeyhint: "done" },
  });
  const clearBtn = wrap.createDiv({
    cls: "syllabus-filter-clear",
    attr: { "aria-label": "Clear filter", role: "button" },
  });
  setIcon(clearBtn, "x");
  filterInput.addEventListener("input", () => h.onFilter(filterInput.value));
  filterInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") filterInput.blur(); // closes the phone keyboard
    else if (ev.key === "Escape") h.onClear(false);
  });
  clearBtn.addEventListener("pointerdown", (ev) => ev.preventDefault()); // keep input focus
  clearBtn.addEventListener("click", () => h.onClear(true));
  return { headerEl, switcherEl, clearBtn, filterInput };
}

/** Fill the switcher slot: a dropdown for several books, a plain title for one. */
export function fillSwitcher(
  switcherEl: HTMLElement,
  books: LoadedBook[],
  current: LoadedBook,
  label: (b: LoadedBook) => string,
  onSelect: (root: string) => void,
): void {
  switcherEl.empty();
  if (books.length <= 1) {
    switcherEl.createDiv({ cls: "syllabus-title", text: label(current) });
    return;
  }
  const sel = switcherEl.createEl("select", { cls: "dropdown syllabus-switcher" });
  for (const b of books) {
    const opt = sel.createEl("option", { text: label(b), value: b.root });
    if (b.root === current.root) opt.selected = true;
  }
  sel.addEventListener("change", () => onSelect(sel.value));
}
