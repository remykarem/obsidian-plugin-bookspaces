import { ItemView, Notice, Platform, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { applyEdit, promptText } from "./actions";
import { bookLabel, loadBooks, writableBook, type LoadedBook } from "./books";
import { libraryGroups } from "./library";
import { openLibraryMenu } from "./libraryMenu";
import { renderLibrary } from "./libraryView";
import { DragWiring } from "./dragWiring";
import { attachPanelGestures } from "./panelGestures";
import {
  loadLastRoot,
  loadLevel,
  loadToggleState,
  saveLastRoot,
  saveLevel,
  saveToggleState,
  type CollapseMode,
  type Level,
} from "./deviceState";
import { addEntry, insertPart } from "./edits";
import {
  openBookMenu,
  openEntryMenu,
  openOptionsMenu,
  openStructuralMenu,
  openUnsortedMenu,
} from "./menus";
import { refreshTitles } from "./refreshActions";
import type { MenuHost } from "./menuHost";
import { buildRows, referencedPaths, type Row, type ViewState } from "./model";
import { renderRow, renderUnsorted, type DragApi, type EntryRow, type RowHost } from "./rowRenderer";
import { TitleWatch } from "./titleWatch";
import { subtreeLines } from "./dragDrop";
import { MANIFEST_NAME, bookPages, findManifests, makeDisplayTitle, makeResolver, owningRoot, rootOf } from "./vaultIndex";
import { renderBanners, setOption } from "./bookChrome";
import { applyHeaderMode, buildHeader, type HeaderEls } from "./viewHeader";

export const VIEW_TYPE = "syllabus-view";

export class SyllabusView extends ItemView {
  private currentRoot: string | null = null;
  private mode: CollapseMode = "expanded";
  private toggled = new Set<string>();
  private filter = "";
  private scrollActive = false;
  private books: LoadedBook[] = [];
  private level: Level = "book";
  private drag: DragWiring;
  // Before Obsidian has indexed the vault, links can't be resolved yet. Showing them
  // would flash every entry as "missing", so wait for the first 'resolved' event.
  private cacheReady = false;
  private revealNext = false;
  private revealPath: string | null = null; // a page to highlight on the next render (Reveal in Syllabus)
  private lastScroll = 0; // when the list last scrolled; a long-press during a scroll is ignored
  private collapsible = false;
  private titles = new TitleWatch(this.app);

  private header!: HeaderEls;
  private clearBtn!: HTMLElement;
  private bodyEl!: HTMLElement;
  private filterInput!: HTMLInputElement;

  private menuHost: MenuHost;
  private rowHost: RowHost;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.menuHost = this.makeMenuHost();
    this.rowHost = this.makeRowHost();
    this.drag = new DragWiring({
      app: this.app,
      currentBook: () => this.books.find((b) => b.root === this.currentRoot),
      isFiltered: () => !!this.filter.trim(),
      refreshSoon: () => this.refreshSoon(),
    });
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
      setAll: (t) => this.setAll(t),
      refreshSoon: () => this.refreshSoon(),
      openFile: (f) => this.openFile(f),
      activateEntry: (row, manifest) => this.activateEntry(row, manifest),
      addAtEnd: (loaded, what) => this.addAtEnd(loaded, what),
      setOption: (manifest, values) => setOption(this.app, this.books, manifest, values),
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
        return view.drag.api();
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
      onSetAll: (t) => this.setAll(t),
      onBack: () => this.showLibrary(),
      onFilter: (value) => this.setFilter(value),
      onClear: (refocus) => this.clearFilter(refocus),
    });
    this.header = els;
    this.clearBtn = els.clearBtn;
    this.filterInput = els.filterInput;
    this.bodyEl = root.createDiv({ cls: "syllabus-body" });
    attachPanelGestures(root, this.bodyEl, {
      lastScroll: () => this.lastScroll,
      onScroll: () => (this.lastScroll = Date.now()),
      openBookMenu: (pos) => openBookMenu(this.menuHost, pos), // empty space: add to the end of the book
      onBackSwipe: () => this.level === "book" && this.showLibrary(),
    });
    this.drag.attachEnd(this.bodyEl);

    const saved = loadLastRoot(this.app);
    if (saved !== null) this.currentRoot = saved;
    this.level = loadLevel(this.app);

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
      this.app.metadataCache.on("changed", (f) => {
        if (this.titles.changed(f, this.level === "book" ? this.currentRoot : null)) this.refreshSoon(); // no reveal or scroll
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

  /** Drop the filter text (each level has its own filter). */
  private resetFilter(): void {
    this.filter = "";
    this.filterInput.value = "";
    this.clearBtn.removeClass("is-visible");
  }

  /** Go up to the Library (only meaningful with several books). */
  showLibrary(): void {
    this.setLevel("library");
  }

  /** Open a book's nav (used by the Library rows and the "Open book…" command). */
  showBook(root: string, page?: string): void {
    this.selectRoot(root);
    this.revealPath = page ?? null;
    this.revealNext = true;
    this.scrollActive = true;
    this.setLevel("book");
  }

  private setLevel(level: Level): void {
    this.level = level;
    saveLevel(this.app, level);
    this.resetFilter();
    void this.refresh();
  }

  private clearFilter(refocus: boolean): void {
    this.filterInput.value = "";
    this.setFilter("");
    if (refocus) this.filterInput.focus();
  }

  /** Switch to the book that owns the file being viewed (only when it belongs to one). */
  private followActiveFile(file: TFile | null): void {
    if (!file) return;
    const roots = findManifests(this.app).map(rootOf);
    const owner = owningRoot(roots, file.path);
    if (owner !== null && owner !== this.currentRoot) {
      this.selectRoot(owner);
      if (this.filterInput) this.resetFilter();
    }
  }

  private selectRoot(root: string): void {
    this.currentRoot = root;
    saveLastRoot(this.app, root);
    const state = loadToggleState(this.app, root);
    this.toggled = state.toggled;
    this.mode = state.mode;
  }

  private saveToggled(): void {
    if (this.currentRoot === null) return;
    saveToggleState(this.app, this.currentRoot, { mode: this.mode, toggled: this.toggled });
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
    if (this.level === "library") this.renderLibraryLevel();
    else this.render();
  }

  private renderEmpty(): void {
    applyHeaderMode(this.header, { title: "Syllabus", showBack: false, showGear: false, placeholder: "Filter…" });
    this.bodyEl.empty();
    const p = this.bodyEl.createDiv({ cls: "syllabus-empty" });
    p.createEl("p", { text: `No ${MANIFEST_NAME} found in this vault.` });
    p.createEl("p", {
      text: `Add a ${MANIFEST_NAME} to a folder to turn it into a book.`,
      cls: "syllabus-hint",
    });
  }

  private render(): void {
    const loaded = this.books.find((b) => b.root === this.currentRoot);
    if (!loaded) return;
    const { manifest, book } = loaded;
    const resolver = makeResolver(this.app, manifest);
    const activeFile = this.app.workspace.getActiveFile();
    this.collapsible = book.options.collapsible;

    const filterText = this.filter.trim();
    const state: ViewState = {
      mode: this.mode,
      toggled: this.toggled,
      filter: filterText,
      activePath: this.revealPath ?? activeFile?.path ?? null,
      reveal: this.revealNext,
    };

    applyHeaderMode(this.header, {
      title: bookLabel(this.app, loaded),
      showBack: true,
      showGear: true,
      showTreeActions: book.options.collapsible,
      placeholder: "Filter…",
    });

    const before = this.revealNext ? [...this.toggled].sort().join("\n") : "";
    const rows = buildRows(book, resolver, state, makeDisplayTitle(this.app, manifest));
    if (this.revealNext && [...this.toggled].sort().join("\n") !== before) this.saveToggled();
    this.revealNext = false;
    this.revealPath = null;
    const keepScroll = this.bodyEl.scrollTop;
    this.bodyEl.empty();

    renderBanners(this.bodyEl, loaded);
    const activeEl = this.renderList(rows, manifest, filterText);
    if (book.options.unsorted === "show" && !filterText) this.renderUnsortedGroup(loaded, activeFile);

    if (this.scrollActive && activeEl) activeEl.scrollIntoView({ block: "nearest" });
    else this.bodyEl.scrollTop = keepScroll;
    this.scrollActive = false;
  }

  private renderList(rows: Row[], manifest: TFile, filterText: string): HTMLElement | null {
    this.drag.reset();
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

  private renderLibraryLevel(): void {
    applyHeaderMode(this.header, { title: "Library", showBack: false, showGear: false, placeholder: "Filter books…" });
    const infos = this.books.map((b) => ({ root: b.root, title: bookLabel(this.app, b), book: b.book }));
    const query = this.filter.trim();
    const items = libraryGroups(infos, query, this.currentRoot);
    this.collapsible = false;
    renderLibrary(this.bodyEl, items, !!query, (root) => this.showBook(root), {
      lastScroll: () => this.lastScroll,
      onMenu: (root, pos) => openLibraryMenu(this.menuHost, root, pos, () => this.showBook(root)),
    });
  }

  /** The "Refresh titles from pages" command: the book on show, if writable. */
  refreshTitles(): void {
    const loaded = this.writable();
    if (loaded) void refreshTitles(this.app, loaded.manifest, "interactive").then(() => this.refreshSoon());
  }

  private writable(): LoadedBook | null {
    return writableBook(this.books.find((b) => b.root === this.currentRoot));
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

  /** Expand/collapse all. Clears revealNext so the active page doesn't re-open its ancestors. */
  private setAll(target: "expanded" | "collapsed"): void {
    this.mode = target;
    this.toggled = new Set();
    this.revealNext = false;
    this.saveToggled();
    this.render();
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
      new Notice(`"${row.label}" links to a page that doesn't exist. Fix the link in ${manifest.name}.`);
    } else {
      new Notice(`"${row.label}" is a stub. Creating pages from stubs comes with edit mode.`);
    }
  }

  private async openFile(file: TFile): Promise<void> {
    await this.app.workspace.getLeaf(false).openFile(file);
    if (Platform.isPhone) this.app.workspace.leftSplit.collapse();
  }
}
