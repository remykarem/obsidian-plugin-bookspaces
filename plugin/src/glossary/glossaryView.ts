// The Glossary page: a read-only view generated from a book's boldfaced terms. Nothing is written to the vault.

import { ItemView, type TAbstractFile, type TFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import { loadBooks, type LoadedBook } from "../vault/books";
import { groupByLetter, type GlossaryEntry } from "./glossary";
import { openGlossaryEntry } from "./glossaryJump";
import { GlossaryModel } from "./glossaryModel";
import { VIEW_TYPE_GLOSSARY, openFromGeneratedView } from "./glossaryOpen";

/** Shown after a term whose sentence is only the term itself. */
export const LONE_TEXT = "(see page)";

export class GlossaryView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  root: string | null = null;
  private model = new GlossaryModel(this.app);
  private filter = "";
  private listEl!: HTMLElement;
  private books: LoadedBook[] = [];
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
    if (this.listEl) await this.refresh();
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-glossary-view");
    const page = el.createDiv({ cls: "bookspaces-glossary-page" });
    const input = page.createEl("input", { cls: "bookspaces-glossary-filter", type: "search" });
    input.setAttribute("placeholder", "Filter glossary…");
    input.addEventListener("input", () => {
      this.filter = input.value;
      this.draw();
    });
    page.createEl("hr");
    page.createEl("h1", { text: "Glossary" });
    this.listEl = page.createDiv({ cls: "bookspaces-glossary-list" });
    page.createEl("hr");
    this.registerEvents();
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
  }

  private drawEntry(e: GlossaryEntry): void {
    const el = this.listEl.createDiv({ cls: "bookspaces-glossary-entry" });
    el.setAttr("title", e.title);
    el.createEl("strong", { cls: "bookspaces-glossary-term", text: e.term });
    el.appendChild(document.createTextNode(" — "));
    if (e.lone) {
      el.createSpan({ cls: "bookspaces-glossary-lone", text: LONE_TEXT }); // nothing but the term on the page
      return this.onEntryClick(el, e);
    }
    const s = el.createSpan({ cls: "bookspaces-glossary-sentence" });
    s.appendChild(document.createTextNode(e.sentence.slice(0, e.hl[0])));
    if (e.hl[1] > e.hl[0]) s.createEl("strong", { text: e.sentence.slice(e.hl[0], e.hl[1]) });
    s.appendChild(document.createTextNode(e.sentence.slice(e.hl[1])));
    this.onEntryClick(el, e);
  }

  private onEntryClick(el: HTMLElement, e: GlossaryEntry): void {
    el.addEventListener("click", () => void openGlossaryEntry(this.app, e, (f: TFile, st) => openFromGeneratedView(this.app, f, st)));
  }
}
