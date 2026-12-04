import { setIcon } from "obsidian";
import { buildToolbar, type ToolbarId } from "./entryToolbar";
import type { Pos } from "./gestures/contextGesture";

export interface HeaderEls {
  headerEl: HTMLElement;
  backBtn: HTMLElement;
  titleEl: HTMLElement;
  toolbarEl: HTMLElement;
  gearBtn: HTMLElement;
  expandBtn: HTMLElement;
  collapseBtn: HTMLElement;
  clearBtn: HTMLElement;
  filterInput: HTMLInputElement;
}

export interface HeaderHandlers {
  onGear(ev: MouseEvent): void;
  /** The expand-all / collapse-all icons (collapsible books only). */
  onSetAll(target: "expanded" | "collapsed"): void;
  /** Back from a book to the Library. */
  onBack(): void;
  /** A button of the entry action toolbar. */
  onEntryAction(id: ToolbarId, pos: Pos): void;
  onFilter(value: string): void;
  /** Clear the filter; `refocus` puts the cursor back in the input. */
  onClear(refocus: boolean): void;
}

const iconButton = (parent: HTMLElement, cls: string, label: string, icon: string, onClick: (ev: MouseEvent) => void) => {
  const b = parent.createDiv({ cls, attr: { "aria-label": label, role: "button" } });
  setIcon(b, icon);
  b.addEventListener("click", onClick);
  return b;
};

function buildBack(top: HTMLElement, h: HeaderHandlers): HTMLElement {
  const back = iconButton(top, "bookspaces-back", "Back to Bookspaces", "chevron-left", () => h.onBack());
  back.createSpan({ text: "Bookspaces" });
  return back;
}

/** The filter box is created once. Rebuilding it while typing would drop focus (and dismiss the phone keyboard). */
function buildFilter(headerEl: HTMLElement, h: HeaderHandlers) {
  const wrap = headerEl.createDiv({ cls: "bookspaces-filter-wrap" });
  const filterInput = wrap.createEl("input", {
    cls: "bookspaces-filter",
    attr: { type: "search", placeholder: "Filter…", spellcheck: "false", enterkeyhint: "done" },
  });
  const clearBtn = wrap.createDiv({
    cls: "bookspaces-filter-clear",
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
  return { filterInput, clearBtn };
}

/** Build the header: back control, title, expand/collapse and gear buttons, and filter box. */
export function buildHeader(root: HTMLElement, h: HeaderHandlers): HeaderEls {
  const headerEl = root.createDiv({ cls: "bookspaces-header" });
  const top = headerEl.createDiv({ cls: "bookspaces-header-top" });
  const backBtn = buildBack(top, h);
  const titleEl = top.createDiv({ cls: "bookspaces-title" });
  const tree = "clickable-icon bookspaces-tree-btn";
  const expandBtn = iconButton(top, tree, "Expand all", "chevrons-up-down", () => h.onSetAll("expanded"));
  const collapseBtn = iconButton(top, tree, "Collapse all", "chevrons-down-up", () => h.onSetAll("collapsed"));
  const gearBtn = iconButton(top, "clickable-icon bookspaces-options-btn", "Book options", "settings", (ev) => h.onGear(ev));
  const toolbarEl = buildToolbar(headerEl, h.onEntryAction);
  return { headerEl, backBtn, titleEl, toolbarEl, gearBtn, expandBtn, collapseBtn, ...buildFilter(headerEl, h) };
}

export interface HeaderMode {
  title: string;
  showBack: boolean;
  showGear: boolean;
  /** Show the expand-all / collapse-all icons (a collapsible book). */
  showTreeActions?: boolean;
  /** Show the entry action toolbar (the Book level). */
  showToolbar?: boolean;
  placeholder: string;
}

/** Set the title, which of back/gear show, and the filter hint for the current level. */
export function applyHeaderMode(els: HeaderEls, m: HeaderMode): void {
  els.titleEl.setText(m.title);
  els.backBtn.toggleClass("is-hidden", !m.showBack);
  els.gearBtn.toggleClass("is-hidden", !m.showGear);
  for (const b of [els.expandBtn, els.collapseBtn]) b.toggleClass("is-hidden", !m.showTreeActions);
  els.toolbarEl.toggleClass("is-hidden", !m.showToolbar);
  els.filterInput.placeholder = m.placeholder;
}
