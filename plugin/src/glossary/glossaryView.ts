// The Glossary page: a read-only view generated from a book's boldfaced terms. Nothing is written to the vault.

import { ItemView, type Menu, type TAbstractFile, type TFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { bookLabel, loadBooks, type LoadedBook } from "../vault/books";
import { MANIFEST_NAME } from "../vault/vaultIndex";
import { seeText } from "../core/aliasText";
import { NO_DEFINITION_TEXT, groupByLetter, isAlias, type GlossaryEntry } from "./glossary";
import { openGlossaryEntry } from "./glossaryJump";
import { GlossaryModel } from "./glossaryModel";
import { drawSentence } from "./glossaryText";
import { VIEW_TYPE_GLOSSARY, openFromGeneratedView, openGeneratedView } from "./glossaryOpen";
import { revealEntry } from "./glossaryReveal";
import { importedBooks, type MentionedEntry } from "./importedTerms";

/** How long a jumped-to entry stays highlighted. */
export const FLASH_MS = 2500;

export class GlossaryView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  root: string | null = null;
  private model = new GlossaryModel(this.app);
  private filter = "";
  /** The tab shown: "" is this book's own terms, else the root folder of an imported book (SPEC 6k). */
  private activeTab = "";
  private tabsEl!: HTMLElement;
  private listEl!: HTMLElement;
  private inputEl: HTMLInputElement | null = null;
  private books: LoadedBook[] = [];
  /** A term to scroll to and highlight: kept after it is found while the list is still filling, so each redraw re-applies the scroll. */
  private pendingTerm: string | null = null;
  /** The flash of the jumped-to entry lasts until then (a redraw replaces the element, so the new one is flashed too). */
  private flashUntil = 0;
  private refreshSoon = debounce(() => void this.refresh(), 150, true);

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_GLOSSARY;
  }
  getDisplayText(): string {
    return "Glossary";
  }
  getIcon(): string {
    return "book-a";
  }
  getState(): Record<string, unknown> {
    return { root: this.root };
  }
  async setState(state: unknown, _result?: ViewStateResult): Promise<void> {
    const root = (state as { root?: unknown } | null)?.root;
    this.root = typeof root === "string" ? root : null;
    const term = (state as { term?: unknown } | null)?.term;
    if (typeof term === "string" && term) {
      this.pendingTerm = term.toLowerCase();
      this.activeTab = ""; // a term to jump to is one of this book's own
      this.flashUntil = 0;
      this.filter = "";
      if (this.inputEl) this.inputEl.value = "";
    }
    if (this.listEl) await this.refresh();
  }

  /** The "•••" menu: the standard items, then Flashcards for this book. */
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const root = this.root;
    if (root === null) return;
    menu.addItem((item) =>
      item.setTitle("Flashcards").setIcon("layers").onClick(() => void openGeneratedView(this.app, VIEW_TYPE_FLASHCARDS, root)),
    );
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-glossary-view");
    const page = el.createDiv({ cls: "bookspaces-glossary-page" });
    this.tabsEl = page.createDiv({ cls: "bookspaces-import-tabs" });
    this.tabsEl.setAttribute("role", "tablist");
    const input = page.createEl("input", { cls: "bookspaces-glossary-filter", type: "search" });
    input.setAttribute("placeholder", "Filter glossary…");
    this.inputEl = input;
    input.addEventListener("input", () => {
      this.filter = input.value;
      this.draw();
    });
    page.createEl("hr");
    page.createEl("h1", { text: "Glossary" });
    this.listEl = page.createDiv({ cls: "bookspaces-glossary-list" });
    page.createEl("hr");
    this.registerEvents();
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) el.addEventListener(type, () => (this.pendingTerm = null)); // the reader took over: stop re-applying
    await this.refresh();
  }

  async onClose(): Promise<void> {
    this.refreshSoon.cancel();
  }

  private registerEvents(): void {
    const { vault } = this.app;
    this.register(this.model.subscribe(() => this.refreshSoon()));
    const on = (kind: "create" | "delete" | "modify", f: TAbstractFile) => {
      this.model.fileEvent(kind, f);
      if (kind !== "modify" || f.name === MANIFEST_NAME) this.refreshSoon(); // a manifest edit can change the imports
    };
    this.registerEvent(vault.on("create", (f) => on("create", f)));
    this.registerEvent(vault.on("delete", (f) => on("delete", f)));
    this.registerEvent(vault.on("modify", (f) => on("modify", f)));
    this.registerEvent(
      vault.on("rename", (f, old) => {
        this.model.fileEvent("rename", f, old);
        this.refreshSoon();
      }),
    );
  }

  private current(): LoadedBook | undefined {
    return this.books.find((b) => b.root === this.root);
  }

  async refresh(): Promise<void> {
    this.books = await loadBooks(this.app);
    this.draw();
  }

  private message(text: string): void {
    this.listEl.empty();
    this.listEl.createDiv({ cls: "bookspaces-hint", text });
  }

  private draw(): void {
    const loaded = this.current();
    if (!loaded?.book.options.glossary) this.tabsEl.empty();
    if (!loaded) return this.message("This book is no longer available.");
    if (!loaded.book.options.glossary) return this.message("The glossary is turned off for this book.");
    const from = this.drawTabs(loaded);
    if (from) return this.drawImported(loaded, from);
    const d = this.model.data(loaded, this.books, this.filter);
    this.listEl.empty();
    if (d.loading) this.listEl.createDiv({ cls: "bookspaces-hint", text: "Scanning glossary…" });
    if (!d.entries.length && !d.loading) {
      return this.message(this.filter.trim() ? "No matches." : "No boldfaced terms found in this book.");
    }
    for (const g of groupByLetter(d.entries)) {
      this.listEl.createEl("h2", { cls: "bookspaces-glossary-letter", text: g.letter });
      for (const e of g.entries) this.drawEntry(e);
    }
    this.focusPending(d.loading);
  }

  /** The tab strip (only when the book imports glossaries); returns the imported book shown, if the active tab is one. */
  private drawTabs(loaded: LoadedBook): LoadedBook | null {
    const imported = importedBooks(loaded, this.books);
    this.tabsEl.empty();
    if (!imported.some((b) => b.root === this.activeTab)) this.activeTab = "";
    if (!imported.length) return null;
    const tabs: [string, string][] = [["", "This book"], ...imported.map((b): [string, string] => [b.root, `From ${bookLabel(this.app, b)}`])];
    for (const [root, label] of tabs) {
      const on = root === this.activeTab;
      const btn = this.tabsEl.createEl("button", { cls: `bookspaces-import-tab${on ? " is-active" : ""}`, text: label });
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(on));
      btn.addEventListener("click", () => {
        this.activeTab = root;
        this.draw();
      });
    }
    return imported.find((b) => b.root === this.activeTab) ?? null;
  }

  /** The "From <book>" tab: that book's terms mentioned in this book's pages, each with the pages mentioning it. */
  private drawImported(loaded: LoadedBook, from: LoadedBook): void {
    const d = this.model.importedTab(loaded, this.books, from.root, this.filter);
    this.listEl.empty();
    if (d.loading) this.listEl.createDiv({ cls: "bookspaces-hint", text: "Scanning glossary…" });
    if (!d.entries.length && !d.loading) {
      return this.message(this.filter.trim() ? "No matches." : `None of ${bookLabel(this.app, from)}'s terms appear in this book's pages.`);
    }
    for (const g of groupByLetter(d.entries)) {
      this.listEl.createEl("h2", { cls: "bookspaces-glossary-letter", text: g.letter });
      for (const e of g.entries) this.drawImportedEntry(e as MentionedEntry);
    }
  }

  private drawImportedEntry(e: MentionedEntry): void {
    const el = this.drawEntry(e);
    const line = el.createDiv({ cls: "bookspaces-import-pages" });
    line.appendChild(document.createTextNode("Appears in "));
    e.pages.forEach((p, i) => {
      if (i) line.appendChild(document.createTextNode(", "));
      const a = line.createEl("a", { cls: "bookspaces-import-page", text: p.title });
      a.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const f = this.app.vault.getAbstractFileByPath(p.path);
        if (f) void openFromGeneratedView(this.app, f as TFile);
      });
    });
  }

  /**
   * Scroll to the first entry of the pending term (letter heading and entry in view) and flash it.
   * While scanning is still going the list grows and shifts, so it is applied again after every
   * redraw until scanning is done, the reader scrolls, or the term turns out not to be listed.
   */
  private focusPending(loading: boolean): void {
    if (!this.pendingTerm) return;
    const rows = [...this.listEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].filter((x) => x.dataset.term === this.pendingTerm);
    const el = rows.find((x) => !x.dataset.alias) ?? rows[0]; // a term's own row, not another term's alias of that spelling
    if (el) this.reveal(el);
    if (!loading) this.pendingTerm = null;
  }

  private reveal(el: HTMLElement): void {
    revealEntry(el, this.contentEl.clientHeight || Infinity);
    if (!this.flashUntil) this.flashUntil = Date.now() + FLASH_MS;
    const left = this.flashUntil - Date.now();
    if (left <= 0) return;
    el.addClass("is-flashed");
    setTimeout(() => el.removeClass("is-flashed"), left);
  }

  private drawEntry(e: GlossaryEntry): HTMLElement {
    const el = this.listEl.createDiv({ cls: "bookspaces-glossary-entry" });
    el.setAttr("title", e.title);
    el.dataset.term = e.term.toLowerCase();
    el.dataset.at = `${e.path}|${e.start}`;
    if (isAlias(e)) el.dataset.alias = "1";
    el.createEl("strong", { cls: "bookspaces-glossary-term", text: e.term });
    el.appendChild(document.createTextNode(" — "));
    if (isAlias(e)) this.drawSee(el, e);
    else if (e.lone) el.createSpan({ cls: "bookspaces-glossary-lone", text: NO_DEFINITION_TEXT });
    else drawSentence(el.createSpan({ cls: "bookspaces-glossary-sentence" }), e.sentence, e.hl);
    if (e.concept) el.createSpan({ cls: "bookspaces-glossary-source", text: e.title }); // "Concepts": the line is from the concepts file
    this.onEntryClick(el, e);
    return el;
  }

  /** An alias row says `see <main>`; the main term is a link that jumps to its row (when that row is listed). */
  private drawSee(el: HTMLElement, e: GlossaryEntry): void {
    const see = el.createSpan({ cls: "bookspaces-glossary-seewrap" }); // _see **main**_
    see.appendChild(document.createTextNode(seeText("")));
    const link = see.createEl("a", { cls: "bookspaces-glossary-see", text: e.aliasOf });
    link.addEventListener("click", (ev) => {
      const main = [...this.listEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].find((x) => x.dataset.at === `${e.path}|${e.mainStart}`);
      if (!main) return; // not listed here (another tab, or filtered out): the row's own click opens the page
      ev.stopPropagation();
      this.flashUntil = 0;
      this.reveal(main);
    });
  }

  private onEntryClick(el: HTMLElement, e: GlossaryEntry): void {
    el.addEventListener("click", () => void openGlossaryEntry(this.app, e, (f: TFile, st) => openFromGeneratedView(this.app, f, st)));
  }
}
