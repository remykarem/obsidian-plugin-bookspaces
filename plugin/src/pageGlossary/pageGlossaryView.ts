// The Page glossary: a right-sidebar view of the glossary terms of the page being read. Nothing is written to the vault.
// Like the Outline it follows the active Markdown page and keeps showing the last one while a non-Markdown view
// (graph, PDF, image, a panel) is active; it empties only when that page is deleted.

import { ItemView, Platform, debounce, type TAbstractFile, type TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { drawSentence } from "../glossary";
import { seeText } from "../core/aliasText";
import { loadBooks } from "../vault/books";
import { termSourceFor, openTermOnPage } from "../termMarks";
import { PageGlossaryModel, type PageState } from "./pageGlossaryModel";
import type { PageItem } from "./pageGroups";
import { noteClosed } from "./pageGlossaryDismiss";
import { VIEW_TYPE_PAGE_GLOSSARY, openInPlace, PAGE_GLOSSARY_ICON } from "./pageGlossaryOpen";

export const REFRESH_MS = 150;

const MESSAGES: Record<string, string> = {
  "no-page": "Open a page to see its glossary",
  "no-book": "This page isn't in a book",
  off: "Glossary is off for this book",
  empty: "No glossary terms on this page",
  loading: "Loading the page glossary…",
  error: "Couldn't load the page glossary",
};

type Ready = Extract<PageState, { kind: "ready" }>;

export class PageGlossaryView extends ItemView {
  // Field names avoid Obsidian View/ItemView members (`file`, `source`, ...): a clash can break Obsidian's open(). Method names too: a method called `open` here replaced View.open() and left the tab unattached.
  private pgTerms = termSourceFor(this.app);
  private pgModel = new PageGlossaryModel(this.app, this.pgTerms);
  /** The page shown: the active Markdown page, kept while another kind of view is active. */
  private pgPage: TFile | null = null;
  private pgListEl!: HTMLElement;
  private pgBuilt = false;
  private pgEventsOn = false;
  /** Numbers each redraw so a slow read that was overtaken does not draw over a newer one. */
  private pgDrawSeq = 0;
  private refreshSoon = debounce(() => void this.refresh(), REFRESH_MS, true);

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_PAGE_GLOSSARY;
  }
  getDisplayText(): string {
    return "Page glossary";
  }
  getIcon(): string {
    return PAGE_GLOSSARY_ICON;
  }
  getState(): Record<string, unknown> {
    return {};
  }
  async setState(_state: unknown, _result?: ViewStateResult): Promise<void> {}

  /** Obsidian may build the view for a background tab and never call onOpen, so setup is idempotent and driven from several places. */
  async onOpen(): Promise<void> {
    await this.ensureOpen();
  }

  async onClose(): Promise<void> {
    this.refreshSoon.cancel();
    this.pgBuilt = false;
    this.pgEventsOn = false;
    noteClosed(this.app);
  }

  /** Build the list and register the events once; redraw when the content was emptied or replaced from outside. */
  async ensureOpen(): Promise<void> {
    if (this.pgBuilt && this.pgListEl && this.contentEl.contains(this.pgListEl)) return;
    this.pgBuilt = true;
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-page-glossary-view");
    this.pgListEl = el.createDiv({ cls: "bookspaces-pg-list" });
    this.message("loading");
    if (!this.pgEventsOn) {
      this.pgEventsOn = true;
      try {
        this.registerEvents();
      } catch (e) {
        console.error("Bookspaces: Page glossary events", e);
      }
    }
    await this.refresh();
  }

  private registerEvents(): void {
    const { vault, workspace } = this.app;
    this.register(this.pgTerms.subscribe(() => this.refreshSoon()));
    this.registerEvent(workspace.on("active-leaf-change", () => this.refreshSoon()));
    this.registerEvent(workspace.on("file-open", () => this.refreshSoon()));
    const on = (kind: "modify" | "create" | "delete", f: TAbstractFile) => (this.pgTerms.fileEvent(kind, f), this.refreshSoon());
    this.registerEvent(vault.on("modify", (f) => on("modify", f)));
    this.registerEvent(vault.on("create", (f) => on("create", f)));
    this.registerEvent(vault.on("delete", (f) => on("delete", f)));
    this.registerEvent(vault.on("rename", (f, old) => (this.pgTerms.fileEvent("rename", f, old), this.refreshSoon())));
  }

  /** Follow the active file when it is a Markdown page; else keep the page shown, unless it was deleted. */
  private follow(): void {
    const active = this.app.workspace.getActiveFile();
    if (active && active.extension === "md") this.pgPage = active;
    else if (this.pgPage) this.pgPage = (this.app.vault.getAbstractFileByPath(this.pgPage.path) as TFile | null) ?? null;
  }

  async refresh(): Promise<void> {
    this.follow();
    const seq = ++this.pgDrawSeq;
    try {
      const state = await this.pgModel.compute(this.pgPage, await loadBooks(this.app));
      if (seq === this.pgDrawSeq) this.draw(state);
    } catch (e) {
      console.error("Bookspaces: Page glossary failed", e);
      if (seq === this.pgDrawSeq) this.message("error");
    }
  }

  private message(kind: string): void {
    this.pgListEl.empty();
    this.pgListEl.createDiv({ cls: "bookspaces-hint", text: MESSAGES[kind] });
  }

  private draw(state: PageState): void {
    if (state.kind !== "ready") return this.message(state.kind);
    const { defined, mentioned } = state.groups;
    if (!defined.length && !mentioned.length) return this.message("empty");
    this.pgListEl.empty();
    this.group("Defined in this page", defined, state);
    this.group("Mentioned in this page", mentioned, state);
  }

  private group(title: string, items: PageItem[], state: Ready): void {
    if (!items.length) return;
    const box = this.pgListEl.createDiv({ cls: "bookspaces-pg-group" });
    const h = box.createEl("h6", { cls: "bookspaces-pg-heading", text: title });
    h.createSpan({ cls: "bookspaces-pg-count", text: ` · ${items.length}` });
    for (const item of items) this.drawItem(box, item, state);
  }

  private drawItem(box: HTMLElement, item: PageItem, state: Ready): void {
    const el = box.createDiv({ cls: "bookspaces-pg-entry" });
    el.dataset.term = item.key;
    if (item.fromRoot !== undefined) el.dataset.from = item.fromRoot;
    el.createEl("strong", { cls: "bookspaces-pg-term", text: item.term });
    el.appendChild(document.createTextNode(" — ")); // as the main Glossary lists an entry: **term** — sentence
    this.drawText(el, item);
    if (item.more) el.createSpan({ cls: "bookspaces-pg-more", text: ` +${item.more} more` });
    if (item.from) el.createSpan({ cls: "bookspaces-import-tag", text: `from ${item.from}` }); // a term of an imported book
    el.addEventListener("click", () => void this.openEntry(state, item));
  }

  /** The definition as the main Glossary draws it: a lone term's placeholder, else the sentence with the term in bold; a `see <form>` row says so, muted. */
  private drawText(el: HTMLElement, item: PageItem): void {
    const e = item.entry;
    if (item.see !== undefined) {
      const see = el.createSpan({ cls: "bookspaces-pg-text is-lone" }); // _see **form**_
      see.appendChild(document.createTextNode(seeText("")));
      see.createEl("strong", { text: item.see });
      return;
    }
    if (e.lone || !e.sentence) return void el.createSpan({ cls: `bookspaces-pg-text${e.lone ? " is-lone" : ""}`, text: item.text });
    const s = el.createSpan({ cls: "bookspaces-pg-text" });
    drawSentence(s, e.sentence, e.hl);
  }

  private async openEntry(state: Ready, item: PageItem): Promise<void> {
    if (!state.terms) return;
    await openTermOnPage(this.app, state.terms, item.key, state.path, (f, st) => openInPlace(this.app, f, st), item.fromRoot);
    if (Platform.isPhone) this.app.workspace.rightSplit?.collapse(); // the drawer would cover the page
  }
}
