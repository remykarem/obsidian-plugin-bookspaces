// The Tags page: a read-only view generated from a book's tags. Nothing is written to the vault.

import { ItemView, type TAbstractFile, type TFile, type ViewStateResult, type WorkspaceLeaf, debounce } from "obsidian";
import { openFromGeneratedView } from "../glossary";
import { rowSubtitle, type TagGroup } from "../core/tags";
import { loadBooks, type LoadedBook } from "../vault/books";
import { MANIFEST_NAME, isInside } from "../vault/vaultIndex";
import { TagsModel } from "./tagsModel";
import { openTagPage } from "./tagsLocate";
import { VIEW_TYPE_TAGS } from "./tagsOpen";

export class TagsView extends ItemView {
  /** The book (root folder path) this page shows; kept in the view state so it survives a restart. */
  root: string | null = null;
  private model = new TagsModel(this.app);
  private listEl!: HTMLElement;
  private books: LoadedBook[] = [];
  /** What is on screen, so a refresh that changes nothing leaves the page alone. */
  private drawn = "";
  /** Numbers each redraw, so a slow deep read that was overtaken does not draw over a newer one. */
  private drawSeq = 0;
  private refreshSoon = debounce(() => void this.refresh(), 150, true);

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_TAGS;
  }
  getDisplayText(): string {
    return "Tags";
  }
  getIcon(): string {
    return "tag";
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
    el.addClass("bookspaces-tags-view");
    const page = el.createDiv({ cls: "bookspaces-tags-page" });
    page.createEl("hr");
    this.listEl = page.createDiv({ cls: "bookspaces-tags-list" });
    page.createEl("hr");
    this.registerEvents();
    await this.refresh();
  }

  async onClose(): Promise<void> {
    this.refreshSoon.cancel();
  }

  private registerEvents(): void {
    const { vault, metadataCache } = this.app;
    const on = (kind: "create" | "delete" | "modify", f: TAbstractFile) => {
      this.model.fileEvent(kind, f);
      if (kind !== "modify" || f.name === MANIFEST_NAME) this.refreshSoon();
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
    this.registerEvent(metadataCache.on("changed", (f) => this.metaChanged(f)));
    this.registerEvent(metadataCache.on("resolved", () => (this.model.reset(), this.refreshSoon())));
  }

  private metaChanged(f: TFile): void {
    this.model.invalidate(f.path);
    if (this.root !== null && isInside(this.root, f.path)) this.refreshSoon();
  }

  async refresh(): Promise<void> {
    this.books = await loadBooks(this.app);
    await this.draw();
  }

  private message(text: string): void {
    this.show(`message:${text}`, () => this.listEl.createDiv({ cls: "bookspaces-hint", text }));
  }

  /** Redraw the list with `fill`, unless `key` is what is already drawn. */
  private show(key: string, fill: () => void): void {
    if (key === this.drawn) return;
    this.drawn = key;
    this.listEl.empty();
    fill();
  }

  private async draw(): Promise<void> {
    const loaded = this.books.find((b) => b.root === this.root);
    if (!loaded) return this.message("This book is no longer available.");
    if (!loaded.book.options.tags) return this.message("Tags are turned off for this book.");
    const seq = ++this.drawSeq;
    const groups = await this.model.groupsFor(loaded);
    if (seq !== this.drawSeq) return;
    if (!groups.length) return this.message("No tags found in this book.");
    this.show(JSON.stringify(groups), () => groups.forEach((g) => this.drawGroup(g)));
  }

  private drawGroup(g: TagGroup): void {
    const box = this.listEl.createDiv({ cls: "bookspaces-tags-group" });
    box.createEl("h2", { cls: "bookspaces-tags-tag", text: g.tag });
    for (const p of g.pages) {
      const el = box.createDiv({ cls: "bookspaces-tags-entry" });
      el.createDiv({ cls: "bookspaces-tags-entry-title", text: p.title });
      const sub = rowSubtitle(p);
      if (sub) el.createDiv({ cls: "bookspaces-tags-crumb", text: sub });
      el.addEventListener("click", () => void openTagPage(this.app, p.path, g.tag, (f, st) => openFromGeneratedView(this.app, f, st), p.at));
    }
  }
}
