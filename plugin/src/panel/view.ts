import { ItemView, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { writableBook, loadBooks, type LoadedBook } from "../vault/books";
import { loadLastRoot, loadLevel, saveLevel, type Level } from "../vault/deviceState";
import { BookState } from "./collapseState";
import { DragWiring } from "./gestures/dragWiring";
import { attachPanelGestures } from "./gestures/panelGestures";
import { openBookMenu, openOptionsMenu } from "./menus/menus";
import { refreshTitles } from "../titles/refreshActions";
import type { MenuHost } from "./menus/menuHost";
import type { ViewState } from "../core/model";
import type { RowHost } from "./rowRenderer";
import { navSettingsFor } from "../core/navSettings";
import { GlossaryPanel } from "../glossary";
import { TagsPanel } from "../tags";
import { QuotesPanel } from "../quotes";
import { ConceptsPanel } from "../concepts";
import { TitleWatch } from "./titleWatch";
import { findManifests, owningRoot, rootOf } from "../vault/vaultIndex";
import { makeMenuHost, makeRowHost, type ViewOps } from "./viewHosts";
import { buildHeader, type HeaderEls } from "./viewHeader";
import { renderBook, renderEmptyPanel, waitForIndex } from "./bookRender";
import { renderLibraryLevel } from "../library/libraryLevel";
import { registerVaultEvents } from "../vault/vaultEvents";
import { addAtEnd } from "./entryOpen";
import { progressFor } from "../progress/progressStore";
import { runToolbarAction, toolbarActions } from "./entryToolbarState";
import { setToolbarState } from "./entryToolbar";
import { selectionFor, selectionHolds, type CurrentRow, type Selection } from "./selection";
import { paintSelection } from "./selectionDom";

export const VIEW_TYPE = "bookspaces-view";

export class BookspaceView extends ItemView {
  private book = new BookState(this.app);
  private filter = "";
  private scrollActive = false;
  private books: LoadedBook[] = [];
  private level: Level = "book";
  private drag: DragWiring;
  // Before Obsidian has indexed the vault, links can't be resolved yet. Showing them
  // would flash every entry as "missing", so wait for the first 'resolved' event.
  private cacheReady = false;
  private toolbarSeq = 0; // the latest toolbar update wins
  private revealNext = false;
  private revealPath: string | null = null; // a page to highlight on the next render (Reveal in Bookspaces)
  private lastScroll = 0; // when the list last scrolled; a long-press during a scroll is ignored
  private collapsible = false;
  private titles = new TitleWatch(this.app);
  private glossary = new GlossaryPanel(this.app, this);
  private tags = new TagsPanel(this.app);
  private quotes = new QuotesPanel(this.app, this);
  private concepts = new ConceptsPanel(this.app, this);

  private header!: HeaderEls;
  private bodyEl!: HTMLElement;

  private menuHost: MenuHost;
  private rowHost: RowHost;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.menuHost = makeMenuHost(this.ops());
    this.rowHost = makeRowHost(this.ops(), this.menuHost);
    this.drag = new DragWiring({
      app: this.app,
      currentBook: () => this.current(),
      isFiltered: () => !!this.filter.trim(),
      refreshSoon: () => (this.book.selected = null, this.refreshSoon()), // a drop shifts lines: select nothing
      clearScrollStamp: () => (this.lastScroll = 0),
    });
  }

  async onClose(): Promise<void> {
    this.drag.reset(); // never leave the nav scroll-locked behind
  }

  getViewType(): string {
    return VIEW_TYPE;
  }
  getDisplayText(): string {
    return "Bookspaces";
  }
  getIcon(): string {
    return "book-open";
  }

  refreshSoon = debounce(() => void this.refresh(), 150, true);

  /** The live view the menu and row hosts delegate to. */
  private ops(): ViewOps {
    const v = this;
    return {
      get app() {
        return v.app;
      },
      get books() {
        return v.books;
      },
      get collapsible() {
        return v.collapsible;
      },
      get drag() {
        return v.drag;
      },
      get lastScroll() {
        return v.lastScroll;
      },
      current: () => v.current(),
      writable: () => v.writable(),
      selection: () => v.book.selected,
      selectRow: (row) => v.selectRow(row),
      setAll: (t) => v.setAll(t),
      toggle: (key) => v.toggle(key),
      refreshSoon: () => v.refreshSoon(),
      renamedPart: (a, b) => v.book.renameKey(a, b),
      addAtEnd: (loaded, what) => v.addAtEndAndRefresh(loaded, what),
    };
  }

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("bookspaces-view");
    this.header = buildHeader(root, {
      onGear: (ev) => openOptionsMenu(this.menuHost, ev),
      onSetAll: (t) => this.setAll(t),
      onBack: () => this.showLibrary(),
      onEntryAction: (id, pos) => void runToolbarAction(this.menuHost, id, pos),
      onFilter: (value) => this.setFilter(value),
      onClear: (refocus) => this.clearFilter(refocus),
    });
    this.bodyEl = root.createDiv({ cls: "bookspaces-body" });
    attachPanelGestures(root, this.bodyEl, {
      lastScroll: () => this.lastScroll,
      onScroll: () => this.drag.userScrolled() && (this.lastScroll = Date.now()),
      openBookMenu: (pos) => openBookMenu(this.menuHost, pos), // empty space: add to the end of the book
      onBackSwipe: () => this.level === "book" && this.showLibrary(),
    });
    this.drag.attachEnd(this.bodyEl);
    this.restoreDeviceState();
    this.registerEvents();
    this.register(progressFor(this.app).subscribe(() => this.progressChanged()));
    this.register(navSettingsFor(this.app).subscribe(() => this.refreshSoon()));

    this.cacheReady = this.app.workspace.layoutReady;
    this.followActiveFile(this.app.workspace.getActiveFile());
    this.scrollActive = true;
    this.revealNext = true;
    await this.refresh();
  }

  /** The book and level the panel was last on, with that book's collapse state. */
  private restoreDeviceState(): void {
    const saved = loadLastRoot(this.app);
    if (saved !== null) this.book.select(saved);
    this.level = loadLevel(this.app);
  }

  private registerEvents(): void {
    registerVaultEvents(this.app, (ref) => this.registerEvent(ref), {
      onFileOpen: (file) => {
        this.followActiveFile(file);
        this.dropSelectionFor(file);
        this.scrollActive = true;
        this.revealNext = true;
        void this.refresh();
      },
      refreshSoon: () => this.refreshSoon(),
      onLeafChange: () => void this.updateToolbar(),
      fileChanged: (kind, f, old) => (this.glossary.fileEvent(kind, f, old), this.tags.fileEvent(kind, f, old), this.quotes.fileEvent(kind, f, old), this.concepts.fileEvent(kind, f, old)),
      tagsChanged: (f) => this.tags.metaChanged(f, this.level === "book" ? this.current() : undefined),
      titleChanged: (f) => this.titles.changed(f, this.level === "book" ? this.book.root : null),
      onResolved: () => (this.tags.reset(), this.quotes.reset(), this.indexReady()),
    });
  }

  /** Reading progress changed (a click, a menu choice, a reset, a rename, data.json): redraw now. */
  private progressChanged(): void {
    if (this.books.length) this.renderLevel();
  }

  private setFilter(value: string): void {
    this.filter = value;
    this.header.clearBtn.toggleClass("is-visible", value.length > 0);
    if (this.books.length) this.renderLevel(); // with none, keep the empty / indexing panel as is
  }

  /** Drop the filter text (each level has its own filter). */
  private resetFilter(): void {
    this.filter = "";
    this.header.filterInput.value = "";
    this.header.clearBtn.removeClass("is-visible");
  }

  /** Go up to the Library (only meaningful with several books). */
  showLibrary(): void {
    this.setLevel("library");
  }

  /** Open a book's nav (used by the Library rows and the "Open Bookspace…" command). */
  showBook(root: string, page?: string): void {
    this.book.select(root);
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
    this.header.filterInput.value = "";
    this.setFilter("");
    if (refocus) this.header.filterInput.focus();
  }

  /** Switch to the book that owns the file being viewed (only when it belongs to one). */
  private followActiveFile(file: TFile | null): void {
    if (!file) return;
    const roots = findManifests(this.app).map(rootOf);
    const owner = owningRoot(roots, file.path);
    if (owner !== null && owner !== this.book.root) {
      this.book.select(owner);
      if (this.header) this.resetFilter();
    }
  }

  /** Another page of this book is open: it is the current row now, so the selection goes. */
  private dropSelectionFor(file: TFile | null): void {
    if (!file || owningRoot(findManifests(this.app).map(rootOf), file.path) !== this.book.root) return;
    this.book.selected = null;
  }

  /** A tap on a Part, separator or stub (or null: clear). Marks the rows and updates the toolbar, without redrawing the list. */
  private selectRow(row: CurrentRow | null): void {
    const text = this.current()?.text;
    const sel: Selection | null = row && text !== undefined ? selectionFor(row, text) : null;
    if (!sel && !this.book.selected) return;
    this.book.selected = sel;
    paintSelection(this.bodyEl, sel);
    void this.updateToolbar();
  }

  /** The manifest changed under the selection (sync, a hand edit): drop it unless its line still holds the same row. */
  private dropStaleSelection(): void {
    const sel = this.book.selected;
    const loaded = this.current();
    if (sel && (!loaded || !selectionHolds(loaded.text, sel))) this.book.selected = null;
  }

  async refresh(): Promise<void> {
    if (!this.cacheReady) return waitForIndex(this.bodyEl, () => this.cacheReady, () => this.indexReady());
    this.books = await loadBooks(this.app);
    if (!this.books.length) return renderEmptyPanel(this.header, this.bodyEl);
    if (this.book.root === null || !this.books.some((b) => b.root === this.book.root)) {
      this.book.select(this.books[0].root);
    }
    this.dropStaleSelection();
    this.renderLevel();
    void this.updateToolbar();
  }

  /** Enable the toolbar buttons for the current row: the selected Part, separator or stub, else the entry the open page is. */
  private async updateToolbar(): Promise<void> {
    if (!this.header) return;
    const seq = ++this.toolbarSeq;
    const actions = this.level === "book" ? await toolbarActions(this.app, this.current(), this.book.selected) : null;
    if (seq === this.toolbarSeq) setToolbarState(this.header.toolbarEl, actions);
  }

  private indexReady(): void {
    this.cacheReady = true;
    this.refreshSoon();
  }

  /** Draw whichever level is showing. Both leave the filter input alone. */
  private renderLevel(): void {
    if (this.level === "library") this.renderLibraryLevel();
    else this.render();
  }

  private current(): LoadedBook | undefined {
    return this.books.find((b) => b.root === this.book.root);
  }

  private viewState(): ViewState {
    return {
      mode: this.book.mode,
      toggled: this.book.toggled,
      filter: this.filter.trim(),
      activePath: this.revealPath ?? this.app.workspace.getActiveFile()?.path ?? null,
      reveal: this.revealNext,
    };
  }

  private render(): void {
    const loaded = this.current();
    if (!loaded) return;
    this.collapsible = loaded.book.options.collapsible;
    const revealing = this.revealNext;
    const changed = renderBook({
      app: this.app,
      loaded,
      books: this.books,
      state: this.viewState(),
      header: this.header,
      body: this.bodyEl,
      drag: this.drag,
      rowHost: this.rowHost,
      glossary: this.glossary,
      tags: this.tags,
      quotes: this.quotes,
      concepts: this.concepts,
      scrollActive: this.scrollActive,
    });
    if (revealing && changed) this.book.save();
    this.revealNext = false;
    this.revealPath = null;
    this.scrollActive = false;
  }

  private renderLibraryLevel(): void {
    this.collapsible = false;
    renderLibraryLevel({
      app: this.app,
      books: this.books,
      currentRoot: this.book.root,
      filter: this.filter,
      header: this.header,
      body: this.bodyEl,
      menuHost: this.menuHost,
      lastScroll: () => this.lastScroll,
      onOpen: (root) => this.showBook(root),
    });
  }

  /** The "Refresh titles from pages" command: the book on show, if writable. */
  refreshTitles(): void {
    const loaded = this.writable();
    if (loaded) void refreshTitles(this.app, loaded.manifest, "interactive").then(() => this.refreshSoon());
  }

  private writable(): LoadedBook | null {
    return writableBook(this.current());
  }

  private async addAtEndAndRefresh(loaded: LoadedBook, what: "entry" | "part"): Promise<void> {
    if (!this.writable()) return;
    if (await addAtEnd(this.app, loaded, what)) this.refreshSoon();
  }

  /** Expand/collapse all. Clears revealNext so the active page doesn't re-open its ancestors. */
  private setAll(target: "expanded" | "collapsed"): void {
    this.book.setAll(target);
    this.revealNext = false;
    this.render();
  }

  private toggle(key: string): void {
    this.book.flip(key);
    this.render();
  }
}
