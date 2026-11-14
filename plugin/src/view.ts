import { ItemView, Notice, Platform, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { applyEdit, promptText } from "./actions";
import { SUPPORTED_VERSION, bookLabel, loadBooks, type LoadedBook } from "./books";
import { attachContext } from "./contextGesture";
import {
  loadLastRoot,
  loadToggleState,
  saveLastRoot,
  saveToggleState,
} from "./deviceState";
import { addEntry, insertPart } from "./edits";
import {
  openBookMenu,
  openEntryMenu,
  openOptionsMenu,
  openStructuralMenu,
  openUnsortedMenu,
} from "./menus";
import type { MenuHost } from "./menuHost";
import { buildRows, referencedPaths, type Row, type ViewState } from "./model";
import { renderRow, renderUnsorted, type DragApi, type EntryRow, type RowHost } from "./rowRenderer";
import { attachEndDrop, newDragState, resetDrag, subtreeLines } from "./dragDrop";
import { END, performDrop, placementFor } from "./moveActions";
import { MANIFEST_NAME, bookPages, findManifests, makeResolver, owningRoot, rootOf } from "./vaultIndex";
import { buildHeader, fillSwitcher } from "./viewHeader";

export const VIEW_TYPE = "syllabus-view";

export class SyllabusView extends ItemView {
  private currentRoot: string | null = null;
  private toggled = new Set<string>();
  private filter = "";
  private scrollActive = false;
  private books: LoadedBook[] = [];
  private dragState = newDragState();
  private lineCache: { text: string; lines: string[] } | null = null;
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

  private menuHost: MenuHost;
  private rowHost: RowHost;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.menuHost = this.makeMenuHost();
    this.rowHost = this.makeRowHost();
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

  /** What the menu builders need from this view. */
  private makeMenuHost(): MenuHost {
    const view = this;
    return {
      get app() {
        return view.app; // read live: don't rely on it being set when the constructor runs
      },
      currentBook: () => this.books.find((b) => b.root === this.currentRoot),
      writable: () => this.writable(),
      refreshSoon: () => this.refreshSoon(),
      openFile: (f) => this.openFile(f),
      activateEntry: (row, manifest) => this.activateEntry(row, manifest),
      addAtEnd: (loaded, what) => this.addAtEnd(loaded, what),
      setOption: (manifest, values) => this.setOption(manifest, values),
    };
  }

  /** What the row builders need from this view (`collapsible` is read live). */
  private makeRowHost(): RowHost {
    const view = this;
    return {
      get app() {
        return view.app;
      },
      get collapsible() {
        return view.collapsible;
      },
      get drag() {
        return view.dragApi();
      },
      lastScroll: () => this.lastScroll,
      toggle: (key) => this.toggle(key),
      activateEntry: (row, manifest) => this.activateEntry(row, manifest),
      openFile: (f) => this.openFile(f),
      openEntryMenu: (row, pos) => openEntryMenu(this.menuHost, row, pos),
      openStructuralMenu: (row, pos) => openStructuralMenu(this.menuHost, row, pos),
      openUnsortedMenu: (f, pos) => openUnsortedMenu(this.menuHost, f, pos),
    };
  }

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("syllabus-view");
    const els = buildHeader(root, {
      onGear: (ev) => openOptionsMenu(this.menuHost, ev),
      onFilter: (value) => this.setFilter(value),
      onClear: (refocus) => this.clearFilter(refocus),
    });
    this.headerEl = els.headerEl;
    this.switcherEl = els.switcherEl;
    this.clearBtn = els.clearBtn;
    this.filterInput = els.filterInput;
    this.bodyEl = root.createDiv({ cls: "syllabus-body" });
    // Right-click or long-press on empty space: add to the end of the book.
    attachContext(this.bodyEl, (pos) => openBookMenu(this.menuHost, pos), { lastScroll: () => this.lastScroll });
    this.bodyEl.addEventListener("scroll", () => (this.lastScroll = Date.now()), { passive: true });
    attachEndDrop(this.bodyEl, {
      state: this.dragState,
      onDropEnd: (source) => {
        const loaded = this.dragApi() && this.books.find((b) => b.root === this.currentRoot);
        if (loaded) void performDrop(this.app, loaded.manifest, source, END).then(() => this.refreshSoon());
      },
    });

    const saved = loadLastRoot(this.app);
    if (saved !== null) this.currentRoot = saved;

    this.registerVaultEvents();

    this.cacheReady = this.app.workspace.layoutReady;
    this.followActiveFile(this.app.workspace.getActiveFile());
    this.scrollActive = true;
    this.revealNext = true;
    await this.refresh();
  }

  private registerVaultEvents(): void {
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
    saveLastRoot(this.app, root);
    const state = loadToggleState(this.app, root);
    this.toggled = state.toggled;
    this.shownExpand = state.expand;
  }

  private saveToggled(): void {
    if (this.currentRoot === null) return;
    saveToggleState(this.app, this.currentRoot, { expand: this.shownExpand, toggled: this.toggled });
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
    this.books = await loadBooks(this.app);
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

  /**
   * Saved toggles are flips from the default for this `syllabusExpand`. If the book's
   * setting changed since they were saved, they would invert, so start fresh.
   */
  private syncExpand(expand: unknown): void {
    const expandNow = String(expand);
    if (this.shownExpand === expandNow) return;
    if (this.shownExpand !== null) this.toggled.clear();
    this.shownExpand = expandNow;
    this.saveToggled();
  }

  private render(): void {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!loaded) return;
    const { manifest, book } = loaded;
    const resolver = makeResolver(this.app, manifest);
    const activeFile = this.app.workspace.getActiveFile();
    this.collapsible = book.options.collapsible;
    this.syncExpand(book.options.expand);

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

    this.renderBanners(loaded);
    const activeEl = this.renderList(rows, manifest, filterText);
    if (book.options.unsorted === "show" && !filterText) this.renderUnsortedGroup(loaded, activeFile);

    if (this.scrollActive && activeEl) activeEl.scrollIntoView({ block: "nearest" });
    else this.bodyEl.scrollTop = keepScroll;
    this.scrollActive = false;
  }

  private renderBanners({ book }: LoadedBook): void {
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
  }

  /** Render the rows; returns the first active entry's element, if any. */
  /** Drag and drop works on desktop, in a writable book, and not while the list is filtered. */
  private dragApi(): DragApi | null {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!Platform.isDesktop || !loaded || this.filter.trim()) return null;
    if (loaded.book.options.version > SUPPORTED_VERSION) return null;
    return {
      state: this.dragState,
      rawAt: (line) => this.linesOf(loaded.text)[line],
      onDrop: (source, zone, target) => {
        void performDrop(this.app, loaded.manifest, source, placementFor(zone, target)).then(() =>
          this.refreshSoon(),
        );
      },
    };
  }

  private linesOf(text: string): string[] {
    if (this.lineCache?.text !== text) this.lineCache = { text, lines: text.split(/\r?\n/) };
    return this.lineCache.lines;
  }

  private renderList(rows: Row[], manifest: TFile, filterText: string): HTMLElement | null {
    resetDrag(this.dragState); // a redraw replaces the rows, so any drag in progress is void
    this.bodyEl.toggleClass("syllabus-flat", !this.collapsible);
    const list = this.bodyEl.createDiv({ cls: "syllabus-list" });
    let activeEl: HTMLElement | null = null;
    rows.forEach((row, i) => {
      const blocked = row.kind === "entry" ? subtreeLines(rows, i) : undefined;
      const el = renderRow(list, row, manifest, this.rowHost, blocked);
      if (row.kind === "entry" && row.active && !activeEl) activeEl = el;
    });
    if (!rows.length && filterText) {
      list.createDiv({ cls: "syllabus-hint", text: "No matches." });
    }
    return activeEl;
  }

  private renderUnsortedGroup({ manifest, root, book }: LoadedBook, activeFile: TFile | null): void {
    const refs = referencedPaths(book, makeResolver(this.app, manifest));
    const roots = this.books.map((b) => b.root);
    const unsorted = bookPages(this.app, root, roots, book.options.exclude)
      .filter((f) => !refs.has(f.path))
      .sort((a, b) => a.path.localeCompare(b.path));
    if (unsorted.length) renderUnsorted(this.bodyEl, unsorted, activeFile, this.rowHost);
  }

  private renderHeader(current: LoadedBook): void {
    // Only rebuild the switcher when the set of books or the current book changes,
    // so an open dropdown and the filter input aren't disturbed by routine refreshes.
    const label = (b: LoadedBook) => bookLabel(this.app, b);
    const sig = JSON.stringify([this.books.map((b) => [b.root, label(b)]), current.root]);
    if (sig === this.switcherSig) return;
    this.switcherSig = sig;
    fillSwitcher(this.switcherEl, this.books, current, label, (value) => {
      this.selectRoot(value);
      this.filter = "";
      this.filterInput.value = "";
      this.clearBtn.removeClass("is-visible");
      this.revealNext = true;
      this.scrollActive = true;
      void this.refresh();
    });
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

  private toggle(key: string): void {
    if (this.toggled.has(key)) this.toggled.delete(key);
    else this.toggled.add(key);
    this.saveToggled();
    this.render();
  }

  private activateEntry(row: EntryRow, manifest: TFile): void {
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
