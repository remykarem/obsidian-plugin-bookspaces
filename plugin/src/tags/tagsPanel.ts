// The panel's Tags row: a plain clickable row below the Glossary row that opens the Tags page.

import type { App, TAbstractFile, TFile } from "obsidian";
import { withCount } from "../core/asyncCount";
import type { LoadedBook } from "../vault/books";
import { isBookFile, isInside } from "../vault/vaultIndex";
import { TagsModel } from "./tagsModel";
import { openTags } from "./tagsOpen";
import { TagsView } from "./tagsView";

export interface TagsRowState {
  visible: boolean;
  active: boolean;
  count: number;
}

export class TagsPanel {
  private model: TagsModel;
  /** Whether the row was on offer for each book at its last redraw (before the filter), to spot a change. */
  private offered = new Map<string, boolean>();

  constructor(private app: App) {
    this.model = new TagsModel(app);
  }

  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.model.fileEvent(kind, f, oldPath);
  }

  /** Obsidian re-indexed everything. */
  reset(): void {
    this.model.reset();
  }

  /** A page's metadata changed: true when that adds or removes the row of `loaded` (the book on show). */
  metaChanged(f: TFile, loaded: LoadedBook | undefined): boolean {
    this.model.invalidate(f.path);
    if (!loaded || isBookFile(f.name) || !isInside(loaded.root, f.path)) return false;
    return this.offered.get(loaded.root) !== this.has(loaded);
  }

  private has(loaded: LoadedBook): boolean {
    return loaded.book.options.tags && this.model.groups(loaded).length > 0;
  }

  /** Shown when the option is on and the book has a tag; while filtering, only if the filter matches "tags". */
  show(loaded: LoadedBook, filter: string): TagsRowState {
    const offered = this.has(loaded);
    this.offered.set(loaded.root, offered);
    const f = filter.trim().toLowerCase();
    if (!offered || (f && !"tags".includes(f))) return { visible: false, active: false, count: 0 };
    return { visible: true, active: this.app.workspace.getActiveViewOfType(TagsView)?.root === loaded.root, count: this.model.groups(loaded).length };
  }

  /** `addSep`: draw a divider above the row (not when the Glossary row just above has one, or the book ends in a separator). */
  render(body: HTMLElement, root: string, s: TagsRowState, addSep: boolean): void {
    if (!s.visible) return;
    const wrap = body.createDiv({ cls: "bookspaces-tags" });
    if (addSep) wrap.createDiv({ cls: "bookspaces-sep" });
    const el = wrap.createDiv({ cls: "bookspaces-entry is-glossary-row is-tags-row" });
    el.style.setProperty("--bookspaces-depth", "0");
    if (s.active) el.addClass("is-active");
    el.createSpan({ cls: "bookspaces-entry-title", text: withCount("Tags", s.count) });
    el.setAttr("title", "Every page of this book, grouped by tag");
    el.addEventListener("click", () => void openTags(this.app, root));
  }
}
