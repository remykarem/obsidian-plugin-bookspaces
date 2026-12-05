// The Quotes page: a read-only view generated from the quotes in a book's pages. Nothing is written to the vault.

import { Component, ItemView, MarkdownRenderer, type TAbstractFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import type { Menu } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { openGeneratedView } from "../glossary";
import { filterQuotes, isLongQuote, type PageQuote } from "../core/quotes";
import { loadBooks, type LoadedBook } from "../vault/books";
import { isInside } from "../vault/vaultIndex";
import { QuotesModel } from "./quotesModel";
import { openQuote } from "./quotesLocate";
import { VIEW_TYPE_QUOTES } from "./quotesOpen";

// Every own field and method is prefixed `qt`: Obsidian's View has members (open, close, load, file, ...) that a clash would break.
export class QuotesView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  qtRoot: string | null = null;
  private qtModel = new QuotesModel(this.app);
  private qtFilter = "";
  private qtList!: HTMLElement;
  private qtBooks: LoadedBook[] = [];
  /** Every quote of the book, before the filter. */
  private qtAll: PageQuote[] = [];
  /** What is on screen, so a refresh that changes nothing leaves the page alone. */
  private qtDrawn = "";
  /** Numbers each read, so a slow one that was overtaken does not draw over a newer one. */
  private qtSeq = 0;
  /** Owns the rendered Markdown of the quotes on screen. */
  private qtRendered: Component | null = null;
  private qtRefreshSoon = debounce(() => void this.qtRefresh(), 150, true);

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_QUOTES;
  }
  getDisplayText(): string {
    return "Quotes";
  }
  getIcon(): string {
    return "quote";
  }
  getState(): Record<string, unknown> {
    return { root: this.qtRoot };
  }
  async setState(state: unknown, _result?: ViewStateResult): Promise<void> {
    const root = (state as { root?: unknown } | null)?.root;
    this.qtRoot = typeof root === "string" ? root : null;
    if (this.qtList) await this.qtRefresh();
  }

  /** The "•••" menu: the standard items, then Flashcards made from this book's quotes. */
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const root = this.qtRoot;
    if (root === null) return;
    menu.addItem((item) =>
      item.setTitle("Flashcards").setIcon("layers").onClick(() => void openGeneratedView(this.app, VIEW_TYPE_FLASHCARDS, root, { source: "quotes" })),
    );
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-quotes-view");
    const page = el.createDiv({ cls: "bookspaces-quotes-page" });
    const input = page.createEl("input", { cls: "bookspaces-quotes-filter", type: "search" });
    input.setAttribute("placeholder", "Filter quotes…");
    input.addEventListener("input", () => {
      this.qtFilter = input.value;
      this.qtPaint();
    });
    this.qtList = page.createDiv({ cls: "bookspaces-quotes-list" });
    this.qtEvents();
    await this.qtRefresh();
  }

  async onClose(): Promise<void> {
    this.qtRefreshSoon.cancel();
    this.qtDropRendered();
  }

  private qtEvents(): void {
    const { vault, metadataCache } = this.app;
    const on = (kind: "create" | "delete" | "modify", f: TAbstractFile) => {
      this.qtModel.fileEvent(kind, f);
      if (this.qtRoot !== null && isInside(this.qtRoot, f.path)) this.qtRefreshSoon();
    };
    this.registerEvent(vault.on("create", (f) => on("create", f)));
    this.registerEvent(vault.on("delete", (f) => on("delete", f)));
    this.registerEvent(vault.on("modify", (f) => on("modify", f)));
    this.registerEvent(
      vault.on("rename", (f, old) => {
        this.qtModel.fileEvent("rename", f, old);
        this.qtRefreshSoon();
      }),
    );
    this.registerEvent(metadataCache.on("resolved", () => (this.qtModel.reset(), this.qtRefreshSoon())));
  }

  async qtRefresh(): Promise<void> {
    this.qtBooks = await loadBooks(this.app);
    const loaded = this.qtBooks.find((b) => b.root === this.qtRoot);
    if (!loaded) return this.qtGone("This book is no longer available.");
    if (!loaded.book.options.quotes) return this.qtGone("Quotes are turned off for this book.");
    const seq = ++this.qtSeq;
    const all = await this.qtModel.quotes(loaded);
    if (seq !== this.qtSeq) return;
    this.qtAll = all;
    this.qtPaint();
  }

  /** The page has nothing to show for this book: drop what was read. */
  private qtGone(text: string): void {
    this.qtSeq++;
    this.qtAll = [];
    this.qtMessage(text);
  }

  private qtMessage(text: string): void {
    this.qtShow(`message:${text}`, () => this.qtList.createDiv({ cls: "bookspaces-hint", text }));
  }

  /** Redraw the list with `fill`, unless `key` is what is already drawn. */
  private qtShow(key: string, fill: () => void): void {
    if (key === this.qtDrawn) return;
    this.qtDrawn = key;
    this.qtDropRendered();
    this.qtList.empty();
    fill();
  }

  private qtPaint(): void {
    const shown = filterQuotes(this.qtAll, this.qtFilter);
    if (!shown.length) return this.qtMessage(this.qtFilter.trim() && this.qtAll.length ? "No matches." : "No quotes found in this book.");
    this.qtShow(JSON.stringify(shown), () => {
      const owner = new Component();
      this.addChild(owner);
      this.qtRendered = owner;
      shown.forEach((q) => this.qtItem(q, owner));
    });
  }

  private qtDropRendered(): void {
    if (this.qtRendered) this.removeChild(this.qtRendered);
    this.qtRendered = null;
  }

  private qtItem(q: PageQuote, owner: Component): void {
    const el = this.qtList.createDiv({ cls: "bookspaces-quotes-item" });
    if (q.comment.trim()) el.createDiv({ cls: "bookspaces-quotes-comment" }).createEl("strong", { text: q.comment });
    const text = el.createDiv({ cls: "bookspaces-quotes-text" });
    void MarkdownRenderer.render(this.app, q.text, text, q.path, owner);
    if (isLongQuote(q.text)) this.qtFold(el, text, q);
    else text.addEventListener("click", (e) => this.qtLinkClick(e, q));
    const src = el.createDiv({ cls: "bookspaces-quotes-source", text: q.source });
    src.setAttr("role", "link");
    src.setAttr("tabindex", "0");
    src.setAttr("title", "Open this quote in its page");
    const go = () => void openQuote(this.app, q.path, q);
    src.addEventListener("click", go);
    src.addEventListener("keydown", (e) => e.key === "Enter" && go());
  }

  /** A long quote starts clipped to a few lines; a tap on it or on its button unfolds and folds it. */
  private qtFold(el: HTMLElement, text: HTMLElement, q: PageQuote): void {
    text.addClass("is-clamped");
    const more = el.createEl("button", { cls: "bookspaces-quotes-more", text: "Show more" });
    more.setAttr("aria-expanded", "false");
    const toggle = () => {
      const open = text.hasClass("is-clamped");
      text.toggleClass("is-clamped", !open);
      more.setText(open ? "Show less" : "Show more");
      more.setAttr("aria-expanded", String(open));
    };
    more.addEventListener("click", toggle);
    text.addEventListener("click", (e) => this.qtLinkClick(e, q) || toggle());
  }

  /** A link in the quote opens its target (and does not fold the quote). True when the click was on a link. */
  private qtLinkClick(e: Event, q: PageQuote): boolean {
    const a = (e.target as HTMLElement).closest?.("a");
    if (!a) return false;
    if (a.classList.contains("internal-link")) {
      e.preventDefault();
      void this.app.workspace.openLinkText(a.getAttribute("data-href") ?? a.getAttribute("href") ?? "", q.path, false);
    }
    return true;
  }
}
