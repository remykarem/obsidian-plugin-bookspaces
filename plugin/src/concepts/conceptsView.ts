// The Concepts page: the terms in a book's BOOKSPACE_CONCEPTS.md, each with its definition and the page that covers it.

import { alsoText } from "../core/aliasText";
import { Component, ItemView, MarkdownRenderer, Menu, type TAbstractFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { filterConcepts } from "../core/concepts";
import { conceptsPath, openFromGeneratedView, openGeneratedView, openGlossaryEntry } from "../glossary";
import { loadBooks, type LoadedBook } from "../vault/books";
import { isInside } from "../vault/vaultIndex";
import { ConceptsModel, type ConceptRow } from "./conceptsModel";
import { confirmDeleteConcept, openConceptDialog } from "./conceptsModal";
import { VIEW_TYPE_CONCEPTS } from "./conceptsOpen";
import { CREATE_PAGE_ICON, CREATE_PAGE_TITLE, createConceptPage, type ConceptPageDeps } from "./createConceptPage";

// Every own field and method is prefixed `cn`: Obsidian's View has members (open, close, load, file, ...) that a clash would break.
export class ConceptsView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  cnRoot: string | null = null;
  private cnModel = new ConceptsModel(this.app);
  private cnFilter = "";
  private cnList!: HTMLElement;
  private cnBooks: LoadedBook[] = [];
  /** Every concept of the book, before the filter. */
  private cnAll: ConceptRow[] = [];
  /** What is on screen, so a refresh that changes nothing leaves the page alone. */
  private cnDrawn = "";
  /** Numbers each read, so a slow one that was overtaken does not draw over a newer one. */
  private cnSeq = 0;
  private cnRendered: Component | null = null;
  private cnRefreshSoon = debounce(() => void this.cnRefresh(), 150, true);

  /** `cnPageDeps`: what "Create page" needs from the panel side (given by main.ts). */
  constructor(leaf: WorkspaceLeaf, private cnPageDeps?: ConceptPageDeps) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_CONCEPTS;
  }
  getDisplayText(): string {
    return "Concepts";
  }
  getIcon(): string {
    return "lightbulb";
  }
  getState(): Record<string, unknown> {
    return { root: this.cnRoot };
  }
  async setState(state: unknown, _result?: ViewStateResult): Promise<void> {
    const root = (state as { root?: unknown } | null)?.root;
    this.cnRoot = typeof root === "string" ? root : null;
    if (this.cnList) await this.cnRefresh();
  }

  /** The "•••" menu: the standard items, then Flashcards made from this book's concepts. */
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const root = this.cnRoot;
    if (root === null) return;
    menu.addItem((item) =>
      item.setTitle("Flashcards").setIcon("layers").onClick(() => void openGeneratedView(this.app, VIEW_TYPE_FLASHCARDS, root, { source: "concepts" })),
    );
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-concepts-view");
    const page = el.createDiv({ cls: "bookspaces-concepts-page" });
    const bar = page.createDiv({ cls: "bookspaces-concepts-bar" });
    const input = bar.createEl("input", { cls: "bookspaces-concepts-filter", type: "search" });
    input.setAttribute("placeholder", "Filter concepts…");
    input.addEventListener("input", () => {
      this.cnFilter = input.value;
      this.cnPaint();
    });
    const add = bar.createEl("button", { cls: "bookspaces-concepts-add mod-cta", text: "Add concept…" });
    add.addEventListener("click", () => {
      if (this.cnRoot !== null) openConceptDialog(this.app, this.cnBooks, { root: this.cnRoot, fixed: true }, () => void this.cnRefresh());
    });
    this.cnList = page.createDiv({ cls: "bookspaces-concepts-list" });
    this.cnEvents();
    await this.cnRefresh();
  }

  async onClose(): Promise<void> {
    this.cnRefreshSoon.cancel();
    this.cnDropRendered();
  }

  private cnEvents(): void {
    const { vault } = this.app;
    this.register(this.cnModel.subscribe(() => this.cnRefreshSoon()));
    const on = (kind: "create" | "delete" | "modify", f: TAbstractFile) => {
      this.cnModel.fileEvent(kind, f);
      // A page edit reaches the list through the Glossary's own change signal; only the concepts file itself redraws here.
      if (this.cnRoot !== null && (kind !== "modify" || f.path === conceptsPath(this.cnRoot)) && isInside(this.cnRoot, f.path)) this.cnRefreshSoon();
    };
    this.registerEvent(vault.on("create", (f) => on("create", f)));
    this.registerEvent(vault.on("delete", (f) => on("delete", f)));
    this.registerEvent(vault.on("modify", (f) => on("modify", f)));
    this.registerEvent(
      vault.on("rename", (f, old) => {
        this.cnModel.fileEvent("rename", f, old);
        this.cnRefreshSoon();
      }),
    );
  }

  async cnRefresh(): Promise<void> {
    this.cnBooks = await loadBooks(this.app);
    const loaded = this.cnBooks.find((b) => b.root === this.cnRoot);
    if (!loaded) return this.cnGone("This book is no longer available.");
    if (!loaded.book.options.concepts) return this.cnGone("Concepts are turned off for this book.");
    const seq = ++this.cnSeq;
    const all = await this.cnModel.rows(loaded, this.cnBooks);
    if (seq !== this.cnSeq) return;
    this.cnAll = all;
    this.cnPaint();
  }

  /** The page has nothing to show for this book: drop what was read. */
  private cnGone(text: string): void {
    this.cnSeq++;
    this.cnAll = [];
    this.cnMessage(text);
  }

  private cnMessage(text: string): void {
    this.cnShow(`message:${text}`, () => this.cnList.createDiv({ cls: "bookspaces-hint", text }));
  }

  /** Redraw the list with `fill`, unless `key` is what is already drawn. */
  private cnShow(key: string, fill: () => void): void {
    if (key === this.cnDrawn) return;
    this.cnDrawn = key;
    this.cnDropRendered();
    this.cnList.empty();
    fill();
  }

  private cnPaint(): void {
    const keep = new Set(filterConcepts(this.cnAll.map((r) => r.concept), this.cnFilter));
    const shown = this.cnAll.filter((r) => keep.has(r.concept));
    if (!shown.length) {
      const filtered = this.cnFilter.trim() && this.cnAll.length;
      return this.cnMessage(filtered ? "No matches." : "No concepts yet. Use the Add concept command.");
    }
    this.cnShow(JSON.stringify(shown.map((r) => [r.concept.term, r.concept.definition, r.concept.line, r.concept.head, r.coveredBy?.path, r.coveredBy?.title])), () => {
      const owner = new Component();
      this.addChild(owner);
      this.cnRendered = owner;
      shown.forEach((r) => this.cnItem(r, owner));
    });
  }

  private cnDropRendered(): void {
    if (this.cnRendered) this.removeChild(this.cnRendered);
    this.cnRendered = null;
  }

  private cnItem(r: ConceptRow, owner: Component): void {
    const { concept: c, coveredBy } = r;
    const el = this.cnList.createDiv({ cls: "bookspaces-concepts-item" });
    if (!c.definition) el.addClass("is-todo");
    const head = el.createDiv({ cls: "bookspaces-concepts-head" });
    head.createEl("strong", { cls: "bookspaces-concepts-term", text: c.term });
    if (c.aliases?.length) head.createSpan({ cls: "bookspaces-concepts-also", text: alsoText(c.aliases.map((a) => a.term)) });
    const more = head.createEl("button", { cls: "bookspaces-concepts-more", text: "⋯" });
    more.setAttr("aria-label", `Actions for ${c.term}`);
    more.addEventListener("click", (e) => this.cnMenu(e, r));
    if (c.definition) {
      const def = el.createDiv({ cls: "bookspaces-concepts-definition" });
      void MarkdownRenderer.render(this.app, c.definition, def, conceptsPath(this.cnRoot ?? ""), owner);
    } else el.createDiv({ cls: "bookspaces-concepts-empty", text: "no definition yet" });
    if (coveredBy) {
      const by = el.createEl("button", { cls: "bookspaces-concepts-defined", text: `defined in ${coveredBy.title}` });
      by.setAttr("title", "Open this page at the term");
      by.addEventListener("click", () => void openGlossaryEntry(this.app, coveredBy, (f, st) => openFromGeneratedView(this.app, f, st)));
    }
  }

  private cnMenu(e: MouseEvent, r: ConceptRow): void {
    const c = r.concept;
    const root = this.cnRoot;
    if (root === null) return;
    const menu = new Menu();
    menu.addItem((i) =>
      i.setTitle("Edit…").setIcon("pencil").onClick(() => openConceptDialog(this.app, this.cnBooks, { root, fixed: true, edit: c }, () => void this.cnRefresh())),
    );
    menu.addItem((i) => i.setTitle(CREATE_PAGE_TITLE).setIcon(CREATE_PAGE_ICON).onClick(() => this.cnCreatePage(r)));
    menu.addItem((i) => i.setTitle("Delete").setIcon("trash").setWarning(true).onClick(() => confirmDeleteConcept(this.app, root, c, () => void this.cnRefresh())));
    menu.showAtMouseEvent(e);
  }

  private cnCreatePage(r: ConceptRow): void {
    const deps = this.cnPageDeps;
    if (!deps) return;
    const loaded = this.cnBooks.find((b) => b.root === this.cnRoot);
    void createConceptPage(this.app, deps, loaded, r, () => void this.cnRefresh());
  }
}
