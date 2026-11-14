import { ItemView, Menu, Notice, Platform, TFile, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import {
  applyEdit,
  createPageForStub,
  linkTo,
  pickFile,
  pickTarget,
  promptText,
} from "./actions";
import {
  addEntry,
  indent,
  insertPart,
  insertSeparator,
  linkEntry,
  makeStub,
  moveDown,
  moveUp,
  outdent,
  placeEntry,
  removeEntry,
  removeStructural,
  type EditResult,
} from "./edits";
import { buildRows, referencedPaths, type Row, type ViewState } from "./model";
import { parseSyllabus, type Book } from "./parser";
import {
  MANIFEST_NAME,
  bookPages,
  findManifests,
  makeResolver,
  owningRoot,
  pageTitle,
  rootOf,
} from "./vaultIndex";

export const VIEW_TYPE = "syllabus-view";
const SUPPORTED_VERSION = 1;
const LS_LAST_ROOT = "syllabus:last-root";
const lsToggled = (root: string) => `syllabus:toggled:${root}`;

/** Touches already claimed by a row, so the panel background ignores them. */
const handledTouches = new WeakSet<Event>();

/** A screen position for a context menu. */
type Pos = { x: number; y: number };

interface LoadedBook {
  manifest: TFile;
  root: string;
  book: Book;
}

export class SyllabusView extends ItemView {
  private currentRoot: string | null = null;
  private toggled = new Set<string>();
  private filter = "";
  private scrollActive = false;
  private books: LoadedBook[] = [];
  // Before Obsidian has indexed the vault, links can't be resolved yet. Showing them
  // would flash every entry as "missing", so wait for the first 'resolved' event.
  private cacheReady = false;
  private shownExpand: string | null = null;
  private revealNext = false;
  private lastScroll = 0; // when the list last scrolled; a long-press during a scroll is ignored
  private collapsible = false;

  private headerEl!: HTMLElement;
  private clearBtn!: HTMLElement;
  private switcherEl!: HTMLElement;
  private switcherSig = "";
  private bodyEl!: HTMLElement;
  private filterInput!: HTMLInputElement;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }
  getDisplayText(): string {
    return "Syllabus";
  }
  getIcon(): string {
    return "book-open";
  }

  private refreshSoon = debounce(() => void this.refresh(), 150, true);

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("syllabus-view");
    this.headerEl = root.createDiv({ cls: "syllabus-header" });
    const top = this.headerEl.createDiv({ cls: "syllabus-header-top" });
    this.switcherEl = top.createDiv({ cls: "syllabus-switcher-wrap" });
    const gear = top.createDiv({
      cls: "clickable-icon syllabus-options-btn",
      attr: { "aria-label": "Book options", role: "button" },
    });
    setIcon(gear, "settings");
    gear.addEventListener("click", (ev) => this.openOptionsMenu(ev));

    // The filter input is created once. Rebuilding it while typing would drop focus
    // (and dismiss the phone keyboard).
    const wrap = this.headerEl.createDiv({ cls: "syllabus-filter-wrap" });
    this.filterInput = wrap.createEl("input", {
      cls: "syllabus-filter",
      attr: { type: "search", placeholder: "Filter…", spellcheck: "false", enterkeyhint: "done" },
    });
    this.clearBtn = wrap.createDiv({
      cls: "syllabus-filter-clear",
      attr: { "aria-label": "Clear filter", role: "button" },
    });
    setIcon(this.clearBtn, "x");
    this.filterInput.addEventListener("input", () => this.setFilter(this.filterInput.value));
    this.filterInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") this.filterInput.blur(); // closes the phone keyboard
      else if (ev.key === "Escape") this.clearFilter(false);
    });
    this.clearBtn.addEventListener("pointerdown", (ev) => ev.preventDefault()); // keep input focus
    this.clearBtn.addEventListener("click", () => this.clearFilter(true));
    this.bodyEl = root.createDiv({ cls: "syllabus-body" });
    // Right-click or long-press on empty space: add to the end of the book.
    this.attachContext(this.bodyEl, (pos) => this.openBookMenu(pos));
    this.bodyEl.addEventListener("scroll", () => (this.lastScroll = Date.now()), { passive: true });

    const saved = this.app.loadLocalStorage(LS_LAST_ROOT);
    if (typeof saved === "string") this.currentRoot = saved;

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        this.followActiveFile(file);
        this.scrollActive = true;
        this.revealNext = true;
        void this.refresh();
      }),
    );
    this.registerEvent(this.app.vault.on("create", () => this.refreshSoon()));
    this.registerEvent(this.app.vault.on("delete", () => this.refreshSoon()));
    this.registerEvent(this.app.vault.on("rename", () => this.refreshSoon()));
    this.registerEvent(
      this.app.vault.on("modify", (f) => {
        if (f.name === MANIFEST_NAME) this.refreshSoon();
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        this.cacheReady = true;
        this.refreshSoon();
      }),
    );

    this.cacheReady = this.app.workspace.layoutReady;
    this.followActiveFile(this.app.workspace.getActiveFile());
    this.scrollActive = true;
    this.revealNext = true;
    await this.refresh();
  }

  private setFilter(value: string): void {
    this.filter = value;
    this.clearBtn?.toggleClass("is-visible", value.length > 0);
    this.render();
  }

  private clearFilter(refocus: boolean): void {
    this.filterInput.value = "";
    this.setFilter("");
    if (refocus) this.filterInput.focus();
  }

  /** The gear menu. Every choice is written to this book's SYLLABUS.md frontmatter. */
  private openOptionsMenu(ev: MouseEvent): void {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!loaded) return;
    const { manifest, book } = loaded;
    const o = book.options;
    const menu = new Menu();
    menu.addItem((i) =>
      i
        .setTitle("Collapsible branches")
        .setChecked(o.collapsible)
        .onClick(() => void this.setOption(manifest, { syllabusCollapsible: !o.collapsible })),
    );
    menu.addItem((i) =>
      i
        .setTitle("Numbered chapters")
        .setChecked(o.numbered)
        .onClick(() => void this.setOption(manifest, { syllabusNumbered: !o.numbered })),
    );
    menu.addItem((i) =>
      i
        .setTitle("Show unsorted pages")
        .setChecked(o.unsorted === "show")
        .onClick(() =>
          void this.setOption(manifest, { syllabusUnsorted: o.unsorted === "show" ? "hide" : "show" }),
        ),
    );
    menu.addSeparator();
    const levels: [string, "all" | number][] = [
      ["Start fully expanded", "all"],
      ["Start at 1 level", 1],
      ["Start at 2 levels", 2],
      ["Start at 3 levels", 3],
    ];
    for (const [label, value] of levels) {
      menu.addItem((i) =>
        i
          .setTitle(label)
          .setChecked(o.expand === value)
          .onClick(() => void this.setOption(manifest, { syllabusExpand: value })),
      );
    }
    menu.addSeparator();
    menu.addItem((i) =>
      i.setTitle("Add entry at end…").setIcon("plus").onClick(() => void this.addAtEnd(loaded, "entry")),
    );
    menu.addItem((i) =>
      i.setTitle("Add part at end…").setIcon("heading").onClick(() => void this.addAtEnd(loaded, "part")),
    );
    menu.addSeparator();
    menu.addItem((i) =>
      i
        .setTitle(`Open ${MANIFEST_NAME}`)
        .setIcon("file-text")
        .onClick(() => void this.openFile(manifest)),
    );
    menu.showAtMouseEvent(ev);
  }

  private async setOption(manifest: TFile, values: Record<string, string | number | boolean>): Promise<void> {
    const loaded = this.books.find((b) => b.manifest.path === manifest.path);
    if (loaded && loaded.book.options.version > SUPPORTED_VERSION) {
      new Notice(`This book uses a newer format version than this plugin supports, so it is read-only.`);
      return;
    }
    try {
      await this.app.fileManager.processFrontMatter(manifest, (fm: Record<string, unknown>) => {
        if (fm.syllabusVersion === undefined) fm.syllabusVersion = 1;
        Object.assign(fm, values);
      });
    } catch (e) {
      new Notice(`Couldn't update ${MANIFEST_NAME}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Switch to the book that owns the file being viewed (only when it belongs to one). */
  private followActiveFile(file: TFile | null): void {
    if (!file) return;
    const roots = findManifests(this.app).map(rootOf);
    const owner = owningRoot(roots, file.path);
    if (owner !== null && owner !== this.currentRoot) {
      this.selectRoot(owner);
      this.filter = "";
      if (this.filterInput) {
        this.filterInput.value = "";
        this.clearBtn?.removeClass("is-visible");
      }
    }
  }

  private selectRoot(root: string): void {
    this.currentRoot = root;
    this.app.saveLocalStorage(LS_LAST_ROOT, root);
    this.shownExpand = null;
    try {
      const raw = this.app.loadLocalStorage(lsToggled(root));
      const saved = typeof raw === "string" ? (JSON.parse(raw) as { expand?: string; keys?: string[] }) : {};
      this.toggled = new Set(saved.keys ?? []);
      this.shownExpand = saved.expand ?? null;
    } catch {
      this.toggled = new Set();
    }
  }

  private saveToggled(): void {
    if (this.currentRoot === null) return;
    this.app.saveLocalStorage(
      lsToggled(this.currentRoot),
      JSON.stringify({ expand: this.shownExpand, keys: [...this.toggled] }),
    );
  }

  private async loadBooks(): Promise<LoadedBook[]> {
    const manifests = findManifests(this.app);
    return Promise.all(
      manifests.map(async (manifest) => ({
        manifest,
        root: rootOf(manifest),
        book: parseSyllabus(await this.app.vault.cachedRead(manifest)),
      })),
    );
  }

  async refresh(): Promise<void> {
    if (!this.cacheReady) {
      // Wait for Obsidian to finish indexing (the 'resolved' event), with a fallback.
      this.bodyEl.empty();
      this.bodyEl.createDiv({ cls: "syllabus-hint", text: "Indexing…" });
      window.setTimeout(() => {
        if (!this.cacheReady) {
          this.cacheReady = true;
          this.refreshSoon();
        }
      }, 3000);
      return;
    }
    this.books = await this.loadBooks();
    if (!this.books.length) {
      this.renderEmpty();
      return;
    }
    if (this.currentRoot === null || !this.books.some((b) => b.root === this.currentRoot)) {
      this.selectRoot(this.books[0].root);
    }
    this.render();
  }

  private renderEmpty(): void {
    this.switcherEl.empty();
    this.switcherSig = "";
    this.bodyEl.empty();
    const p = this.bodyEl.createDiv({ cls: "syllabus-empty" });
    p.createEl("p", { text: `No ${MANIFEST_NAME} found in this vault.` });
    p.createEl("p", {
      text: `Add a ${MANIFEST_NAME} to a folder to turn it into a book.`,
      cls: "syllabus-hint",
    });
  }

  private bookLabel(b: LoadedBook): string {
    return b.book.options.title ?? (b.root ? b.root.split("/").pop()! : this.app.vault.getName());
  }

  private render(): void {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!loaded) return;
    const { manifest, root, book } = loaded;
    const resolver = makeResolver(this.app, manifest);
    const activeFile = this.app.workspace.getActiveFile();
    this.collapsible = book.options.collapsible;

    // Saved toggles are flips from the default for this `syllabusExpand`. If the book's
    // setting changed since they were saved, they would invert, so start fresh.
    const expandNow = String(book.options.expand);
    if (this.shownExpand !== expandNow) {
      if (this.shownExpand !== null) this.toggled.clear();
      this.shownExpand = expandNow;
      this.saveToggled();
    }

    const filterText = this.filter.trim();
    const state: ViewState = {
      toggled: this.toggled,
      filter: filterText,
      activePath: activeFile?.path ?? null,
      reveal: this.revealNext,
    };

    // header: switcher + filter (rebuild only when the set of books changes)
    this.renderHeader(loaded);

    const before = this.revealNext ? [...this.toggled].sort().join("\n") : "";
    const rows = buildRows(book, resolver, state);
    if (this.revealNext && [...this.toggled].sort().join("\n") !== before) this.saveToggled();
    this.revealNext = false;
    const keepScroll = this.bodyEl.scrollTop;
    this.bodyEl.empty();

    if (book.options.version > SUPPORTED_VERSION) {
      this.bodyEl.createDiv({
        cls: "syllabus-banner",
        text: `This book uses format version ${book.options.version}; this plugin supports ${SUPPORTED_VERSION}. Showing it read-only.`,
      });
    }
    if (book.warnings.length) {
      const b = this.bodyEl.createDiv({ cls: "syllabus-banner" });
      b.setText(`${book.warnings.length} line(s) in ${MANIFEST_NAME} were not understood.`);
      b.setAttr("title", book.warnings.join("\n"));
    }

    this.bodyEl.toggleClass("syllabus-flat", !this.collapsible);
    const list = this.bodyEl.createDiv({ cls: "syllabus-list" });
    let activeEl: HTMLElement | null = null;
    for (const row of rows) {
      const el = this.renderRow(list, row, manifest);
      if (row.kind === "entry" && row.active && !activeEl) activeEl = el;
    }
    if (!rows.length && filterText) {
      list.createDiv({ cls: "syllabus-hint", text: "No matches." });
    }

    if (book.options.unsorted === "show" && !filterText) {
      const refs = referencedPaths(book, resolver);
      const roots = this.books.map((b) => b.root);
      const unsorted = bookPages(this.app, root, roots, book.options.exclude)
        .filter((f) => !refs.has(f.path))
        .sort((a, b) => a.path.localeCompare(b.path));
      if (unsorted.length) this.renderUnsorted(unsorted, activeFile);
    }

    if (this.scrollActive && activeEl) activeEl.scrollIntoView({ block: "nearest" });
    else this.bodyEl.scrollTop = keepScroll;
    this.scrollActive = false;
  }

  private renderHeader(current: LoadedBook): void {
    // Only rebuild the switcher when the set of books or the current book changes,
    // so an open dropdown and the filter input aren't disturbed by routine refreshes.
    const sig = JSON.stringify([this.books.map((b) => [b.root, this.bookLabel(b)]), current.root]);
    if (sig === this.switcherSig) return;
    this.switcherSig = sig;
    this.switcherEl.empty();
    if (this.books.length > 1) {
      const sel = this.switcherEl.createEl("select", { cls: "dropdown syllabus-switcher" });
      for (const b of this.books) {
        const opt = sel.createEl("option", { text: this.bookLabel(b), value: b.root });
        if (b.root === current.root) opt.selected = true;
      }
      sel.addEventListener("change", () => {
        this.selectRoot(sel.value);
        this.filter = "";
        this.filterInput.value = "";
        this.clearBtn.removeClass("is-visible");
        this.revealNext = true;
        this.scrollActive = true;
        void this.refresh();
      });
    } else {
      this.switcherEl.createDiv({ cls: "syllabus-title", text: this.bookLabel(current) });
    }
  }

  private renderRow(parent: HTMLElement, row: Row, manifest: TFile): HTMLElement {
    if (row.kind === "separator") {
      const sep = parent.createDiv({ cls: "syllabus-sep" });
      this.attachContext(sep, (pos) => void this.openStructuralMenu(row, pos));
      return sep;
    }

    if (row.kind === "part") {
      const el = parent.createDiv({ cls: "syllabus-part" });
      if (this.collapsible) {
        const chev = el.createSpan({ cls: "syllabus-chevron" });
        setIcon(chev, row.collapsed ? "chevron-right" : "chevron-down");
        el.addEventListener("click", () => this.toggle(row.key));
      } else {
        el.addClass("is-static");
      }
      if (row.number) el.createSpan({ cls: "syllabus-number", text: row.number });
      el.createSpan({ cls: "syllabus-part-title", text: row.title });
      this.attachContext(el, (pos) => void this.openStructuralMenu(row, pos));
      return el;
    }

    const el = parent.createDiv({ cls: "syllabus-entry" });
    el.style.setProperty("--syllabus-depth", String(row.depth));
    if (row.stub) el.addClass("is-stub", `is-stub-${row.stub}`);
    if (row.active) el.addClass("is-active");

    const chev = el.createSpan({ cls: "syllabus-chevron" });
    if (row.hasChildren && this.collapsible) {
      setIcon(chev, row.collapsed ? "chevron-right" : "chevron-down");
      chev.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.toggle(row.key);
      });
    }
    if (row.number) el.createSpan({ cls: "syllabus-number", text: row.number });
    el.createSpan({ cls: "syllabus-entry-title", text: row.title });
    if (row.stub === "missing") {
      const warn = el.createSpan({ cls: "syllabus-warn" });
      setIcon(warn, "alert-triangle");
      warn.setAttr("title", "The linked page doesn't exist");
    }

    this.attachContext(el, (pos) => void this.openEntryMenu(row, pos));
    el.addEventListener("click", () => this.activateEntry(row, manifest));
    return el;
  }

  private renderUnsorted(files: TFile[], active: TFile | null): void {
    const wrap = this.bodyEl.createDiv({ cls: "syllabus-unsorted" });
    wrap.createDiv({ cls: "syllabus-sep" });
    const head = wrap.createDiv({ cls: "syllabus-part" });
    head.createSpan({ cls: "syllabus-part-title", text: `Unsorted (${files.length})` });
    head.setAttr("title", `Pages in this book's folder that ${MANIFEST_NAME} doesn't list`);
    for (const f of files) {
      const el = wrap.createDiv({ cls: "syllabus-entry is-unsorted" });
      el.style.setProperty("--syllabus-depth", "0");
      if (active && f.path === active.path) el.addClass("is-active");
      el.createSpan({ cls: "syllabus-chevron" });
      el.createSpan({ cls: "syllabus-entry-title", text: pageTitle(this.app, f) });
      this.attachContext(el, (pos) => void this.openUnsortedMenu(f, pos));
      el.addEventListener("click", () => void this.openFile(f));
    }
  }

  // ------------------------------------------------------------------ edit mode

  /**
   * Right-click (desktop) or long-press (touch) opens a menu. iOS doesn't fire `contextmenu`
   * for a long press, so touch is handled directly: hold 500 ms without moving, the row
   * highlights, and the menu opens when the finger lifts (opening it under a finger that is
   * still down risks the release dismissing it).
   */
  private attachContext(el: HTMLElement, open: (pos: Pos) => void): void {
    let timer: number | undefined;
    let startX = 0;
    let startY = 0;
    let armed = false;
    let lastOpen = 0;
    let lastTouch = 0;
    const cancel = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      armed = false;
      el.removeClass("is-pressing");
    };
    const fire = (pos: Pos) => {
      lastOpen = Date.now();
      open(pos);
    };

    el.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      // Android sends this for a long press too. If a touch just happened, our own handling
      // owns the menu; a mouse right-click is never ignored.
      if (Date.now() - lastTouch < 2000) {
        if (Date.now() - lastOpen < 800 || armed) return;
        cancel();
        lastOpen = Date.now();
      }
      fire({ x: ev.clientX, y: ev.clientY });
    });
    el.addEventListener(
      "touchstart",
      (ev) => {
        // A row's long-press must not also arm the panel behind it. A flag, not
        // stopPropagation, so Obsidian's own gestures (drawer swipes) still see the touch.
        if (handledTouches.has(ev)) return;
        handledTouches.add(ev);
        lastTouch = Date.now();
        cancel();
        if (ev.touches.length !== 1) return;
        const t = ev.touches[0];
        startX = t.clientX;
        startY = t.clientY;
        const pressedAt = Date.now();
        timer = window.setTimeout(() => {
          timer = undefined;
          // Skip if the row was re-rendered away, or the list is still scrolling.
          if (!el.isConnected || this.lastScroll > pressedAt - 300) return;
          armed = true;
          el.addClass("is-pressing");
        }, 500);
      },
      { passive: true },
    );
    el.addEventListener(
      "touchmove",
      (ev) => {
        const t = ev.touches[0];
        if (t && Math.hypot(t.clientX - startX, t.clientY - startY) > 10) cancel();
      },
      { passive: true },
    );
    el.addEventListener("touchend", (ev) => {
      lastTouch = Date.now();
      if (armed && el.isConnected) {
        ev.preventDefault(); // swallow the click that would follow the long-press
        cancel();
        fire({ x: startX, y: startY });
      } else {
        cancel();
      }
    });
    el.addEventListener("touchcancel", cancel);
  }

  private openBookMenu(pos: Pos): void {
    const loaded = this.writable();
    if (!loaded) return;
    const menu = new Menu();
    menu.addItem((i) =>
      i.setTitle("Add entry at end…").setIcon("plus").onClick(() => void this.addAtEnd(loaded, "entry")),
    );
    menu.addItem((i) =>
      i.setTitle("Add part at end…").setIcon("heading").onClick(() => void this.addAtEnd(loaded, "part")),
    );
    menu.showAtPosition(pos);
  }

  private writable(): LoadedBook | null {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!loaded) return null;
    if (loaded.book.options.version > SUPPORTED_VERSION) {
      new Notice("This book uses a newer format version than this plugin supports, so it is read-only.");
      return null;
    }
    return loaded;
  }

  private async addAtEnd(loaded: LoadedBook, what: "entry" | "part"): Promise<void> {
    if (!this.writable()) return;
    const title = await promptText(this.app, what === "entry" ? "New entry" : "New part", "Title");
    if (!title) return;
    await applyEdit(this.app, loaded.manifest, null, null, (t) =>
      what === "entry" ? addEntry(t, title, null, "sibling-after") : insertPart(t, title, Number.MAX_SAFE_INTEGER),
    );
    this.refreshSoon();
  }

  private async openEntryMenu(row: Extract<Row, { kind: "entry" }>, pos: Pos): Promise<void> {
    const loaded = this.writable();
    if (!loaded) return;
    const { manifest, root } = loaded;
    const text = await this.app.vault.read(manifest);
    const line = row.line;
    const exp = { type: "entry" as const, title: row.title, raw: text.split(/\r?\n/)[row.line] };
    const run = (fn: (t: string) => EditResult | null) =>
      void applyEdit(this.app, manifest, line, exp, fn).then(() => this.refreshSoon());
    const menu = new Menu();
    const add = (title: string, icon: string, enabled: boolean, onClick: () => void, warn = false) =>
      menu.addItem((i) => {
        i.setTitle(title).setIcon(icon).setDisabled(!enabled).onClick(onClick);
        if (warn) i.setWarning(true);
      });

    if (row.path) {
      add("Open", "file-text", true, () => this.activateEntry(row, manifest));
      menu.addSeparator();
    }
    add("Move up", "arrow-up", !!moveUp(text, line), () => run((t) => moveUp(t, line)));
    add("Move down", "arrow-down", !!moveDown(text, line), () => run((t) => moveDown(t, line)));
    add("Indent", "indent", !!indent(text, line), () => run((t) => indent(t, line)));
    add("Outdent", "outdent", !!outdent(text, line), () => run((t) => outdent(t, line)));
    menu.addSeparator();
    add("Add child entry…", "corner-down-right", true, () => {
      void promptText(this.app, `New entry under "${row.title}"`, "Title").then((v) => {
        if (v) run((t) => addEntry(t, v, line, "child"));
      });
    });
    add("Add entry below…", "plus", true, () => {
      void promptText(this.app, `New entry after "${row.title}"`, "Title").then((v) => {
        if (v) run((t) => addEntry(t, v, line, "sibling-after"));
      });
    });
    menu.addSeparator();

    const isStub = row.stub === "draft";
    if (isStub) {
      add("Create page", "file-plus", true, () => {
        void createPageForStub(this.app, manifest, root, { line, title: row.title }).then((f) => {
          this.refreshSoon();
          if (f) void this.openFile(f);
        });
      });
    }
    if (isStub || row.stub === "missing") {
      add("Link to existing page…", "link", true, () => {
        const files = this.app.vault.getMarkdownFiles().filter((f) => f.name !== MANIFEST_NAME);
        void pickFile(this.app, files, "Link this entry to…").then((f) => {
          if (f) run((t) => linkEntry(t, line, linkTo(this.app, f, manifest, row.title)));
        });
      });
    }
    if (!isStub) add("Make stub", "eraser", !!makeStub(text, line), () => run((t) => makeStub(t, line)));
    menu.addSeparator();
    add("Insert separator above", "minus", !!insertSeparator(text, line), () => run((t) => insertSeparator(t, line)));
    add("Insert part above…", "heading", !!insertPart(text, "x", line), () => {
      void promptText(this.app, "New part", "Title").then((v) => {
        if (v) run((t) => insertPart(t, v, line));
      });
    });
    menu.addSeparator();
    add("Remove from syllabus", "trash", true, () => run((t) => removeEntry(t, line)), true);
    menu.showAtPosition(pos);
  }

  private async openStructuralMenu(
    row: Extract<Row, { kind: "part" | "separator" }>,
    pos: Pos,
  ): Promise<void> {
    const loaded = this.writable();
    if (!loaded) return;
    const { manifest } = loaded;
    const text = await this.app.vault.read(manifest);
    const line = row.line;
    const raw = text.split(/\r?\n/)[row.line];
    const exp =
      row.kind === "part"
        ? { type: "part" as const, title: row.title, raw }
        : { type: "separator" as const, raw };
    const run = (fn: (t: string) => EditResult | null) =>
      void applyEdit(this.app, manifest, line, exp, fn).then(() => this.refreshSoon());
    const menu = new Menu();
    if (row.kind === "part") {
      menu.addItem((i) =>
        i
          .setTitle("Add entry here…")
          .setIcon("plus")
          .onClick(() => {
            void promptText(this.app, `New entry in "${row.title}"`, "Title").then((v) => {
              if (v) run((t) => addEntry(t, v, line, "child"));
            });
          }),
      );
    }
    menu.addItem((i) =>
      i
        .setTitle("Insert separator above")
        .setIcon("minus")
        .setDisabled(!insertSeparator(text, line))
        .onClick(() => run((t) => insertSeparator(t, line))),
    );
    menu.addItem((i) =>
      i
        .setTitle("Insert part above…")
        .setIcon("heading")
        .setDisabled(!insertPart(text, "x", line))
        .onClick(() => {
          void promptText(this.app, "New part", "Title").then((v) => {
            if (v) run((t) => insertPart(t, v, line));
          });
        }),
    );
    menu.addSeparator();
    menu.addItem((i) =>
      i
        .setTitle(row.kind === "part" ? "Remove heading (keeps its entries)" : "Remove separator")
        .setIcon("trash")
        .setWarning(true)
        .onClick(() => run((t) => removeStructural(t, line))),
    );
    menu.showAtPosition(pos);
  }

  private async openUnsortedMenu(file: TFile, pos: Pos): Promise<void> {
    const loaded = this.writable();
    if (!loaded) return;
    const { manifest, book } = loaded;
    const text = await this.app.vault.read(manifest);
    const title = pageTitle(this.app, file); // the entry shows the page's title, not its file name
    const menu = new Menu();
    menu.addItem((i) =>
      i
        .setTitle("Place under…")
        .setIcon("corner-down-right")
        .onClick(() => {
          void pickTarget(this.app, book, text).then(async (target) => {
            if (!target) return;
            const expect =
              target.line === null ? null : { type: target.type!, title: target.title, raw: target.raw };
            await applyEdit(this.app, manifest, target.line, expect, (t) =>
              placeEntry(t, linkTo(this.app, file, manifest, title), title, target.line, "last"),
            );
            this.refreshSoon();
          });
        }),
    );
    menu.addItem((i) => i.setTitle("Open").setIcon("file-text").onClick(() => void this.openFile(file)));
    menu.showAtPosition(pos);
  }

  private toggle(key: string): void {
    if (this.toggled.has(key)) this.toggled.delete(key);
    else this.toggled.add(key);
    this.saveToggled();
    this.render();
  }

  private activateEntry(row: Extract<Row, { kind: "entry" }>, manifest: TFile): void {
    if (row.href) {
      window.open(row.href, "_blank");
      return;
    }
    if (row.path) {
      const f = this.app.vault.getAbstractFileByPath(row.path);
      if (f instanceof TFile) void this.openFile(f);
      return;
    }
    if (row.stub === "missing") {
      new Notice(`"${row.title}" links to a page that doesn't exist. Fix the link in ${manifest.name}.`);
    } else {
      new Notice(`"${row.title}" is a stub. Creating pages from stubs comes with edit mode.`);
    }
  }

  private async openFile(file: TFile): Promise<void> {
    await this.app.workspace.getLeaf(false).openFile(file);
    if (Platform.isPhone) this.app.workspace.leftSplit.collapse();
  }
}
