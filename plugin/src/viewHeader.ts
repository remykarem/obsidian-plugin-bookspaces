import { setIcon } from "obsidian";

export interface HeaderEls {
  headerEl: HTMLElement;
  backBtn: HTMLElement;
  titleEl: HTMLElement;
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
  onFilter(value: string): void;
  /** Clear the filter; `refocus` puts the cursor back in the input. */
  onClear(refocus: boolean): void;
}

/** Build the header: back control, title, expand/collapse and gear buttons, and filter box. */
export function buildHeader(root: HTMLElement, h: HeaderHandlers): HeaderEls {
  const headerEl = root.createDiv({ cls: "syllabus-header" });
  const top = headerEl.createDiv({ cls: "syllabus-header-top" });
  const backBtn = top.createDiv({
    cls: "syllabus-back",
    attr: { "aria-label": "Back to Library", role: "button" },
  });
  setIcon(backBtn, "chevron-left");
  backBtn.createSpan({ text: "Library" });
  backBtn.addEventListener("click", () => h.onBack());
  const titleEl = top.createDiv({ cls: "syllabus-title" });
  const treeBtn = (icon: string, label: string, target: "expanded" | "collapsed") => {
    const b = top.createDiv({
      cls: "clickable-icon syllabus-tree-btn",
      attr: { "aria-label": label, role: "button" },
    });
    setIcon(b, icon);
    b.addEventListener("click", () => h.onSetAll(target));
    return b;
  };
  const expandBtn = treeBtn("chevrons-up-down", "Expand all", "expanded");
  const collapseBtn = treeBtn("chevrons-down-up", "Collapse all", "collapsed");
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
  return { headerEl, backBtn, titleEl, gearBtn: gear, expandBtn, collapseBtn, clearBtn, filterInput };
}

export interface HeaderMode {
  title: string;
  showBack: boolean;
  showGear: boolean;
  /** Show the expand-all / collapse-all icons (a collapsible book). */
  showTreeActions?: boolean;
  placeholder: string;
}

/** Set the title, which of back/gear show, and the filter hint for the current level. */
export function applyHeaderMode(els: HeaderEls, m: HeaderMode): void {
  els.titleEl.setText(m.title);
  els.backBtn.toggleClass("is-hidden", !m.showBack);
  els.gearBtn.toggleClass("is-hidden", !m.showGear);
  for (const b of [els.expandBtn, els.collapseBtn]) b.toggleClass("is-hidden", !m.showTreeActions);
  els.filterInput.placeholder = m.placeholder;
}
