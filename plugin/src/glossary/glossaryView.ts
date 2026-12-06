// The Glossary page: a read-only view generated from a book's boldfaced terms. Nothing is written to the vault.

import { ItemView, type Menu, type TAbstractFile, type TFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { loadBooks, type LoadedBook } from "../vault/books";
import { NO_DEFINITION_TEXT, groupByLetter, type GlossaryEntry } from "./glossary";
import { openGlossaryEntry } from "./glossaryJump";
import { GlossaryModel } from "./glossaryModel";
import { drawSentence } from "./glossaryText";
import { VIEW_TYPE_GLOSSARY, openFromGeneratedView, openGeneratedView } from "./glossaryOpen";
import { revealEntry } from "./glossaryReveal";

/** How long a jumped-to entry stays highlighted. */
export const FLASH_MS = 2500;

export class GlossaryView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  root: string | null = null;
  private model = new GlossaryModel(this.app);
  private filter = "";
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
      if (kind !== "modify") this.refreshSoon();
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
    if (!loaded) return this.message("This book is no longer available.");
    if (!loaded.book.options.glossary) return this.message("The glossary is turned off for this book.");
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

  /**
   * Scroll to the first entry of the pending term (letter heading and entry in view) and flash it.
   * While scanning is still going the list grows and shifts, so it is applied again after every
   * redraw until scanning is done, the reader scrolls, or the term turns out not to be listed.
   */
  private focusPending(loading: boolean): void {
    if (!this.pendingTerm) return;
    const el = [...this.listEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].find((x) => x.dataset.term === this.pendingTerm);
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

  private drawEntry(e: GlossaryEntry): void {
    const el = this.listEl.createDiv({ cls: "bookspaces-glossary-entry" });
    el.setAttr("title", e.title);
    el.dataset.term = e.term.toLowerCase();
    el.createEl("strong", { cls: "bookspaces-glossary-term", text: e.term });
    el.appendChild(document.createTextNode(" — "));
    if (e.lone) el.createSpan({ cls: "bookspaces-glossary-lone", text: NO_DEFINITION_TEXT });
    else drawSentence(el.createSpan({ cls: "bookspaces-glossary-sentence" }), e.sentence, e.hl);
    if (e.concept) el.createSpan({ cls: "bookspaces-glossary-source", text: e.title }); // "Concepts": the line is from the concepts file
    this.onEntryClick(el, e);
  }

  private onEntryClick(el: HTMLElement, e: GlossaryEntry): void {
    el.addEventListener("click", () => void openGlossaryEntry(this.app, e, (f: TFile, st) => openFromGeneratedView(this.app, f, st)));
  }
}
