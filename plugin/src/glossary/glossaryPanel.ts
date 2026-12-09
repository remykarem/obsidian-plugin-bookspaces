// The panel's Glossary row: one plain clickable row above Unsorted that opens the Glossary page.

import type { App, TAbstractFile } from "obsidian";
import { withCount } from "../core/asyncCount";
import type { LoadedBook } from "../vault/books";
import { GlossaryModel } from "./glossaryModel";
import { openGlossary } from "./glossaryOpen";
import { GlossaryView } from "./glossaryView";

/** The panel view: redrawn when scanning changes terms; `register` runs its callback on close. */
export interface GlossaryRowHost {
  refreshSoon(): void;
  register(cb: () => void): void;
}

export interface GlossaryRowState {
  visible: boolean;
  active: boolean;
  count: number;
}

export class GlossaryPanel {
  private model: GlossaryModel;

  constructor(private app: App, host: GlossaryRowHost) {
    this.model = new GlossaryModel(app);
    host.register(this.model.subscribe(() => host.refreshSoon()));
  }

  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.model.fileEvent(kind, f, oldPath);
  }

  /** Shown when the option is on and the book has a term; while filtering, only if the filter matches "glossary". */
  show(loaded: LoadedBook, books: LoadedBook[], filter: string): GlossaryRowState {
    const f = filter.trim().toLowerCase();
    if (!loaded.book.options.glossary || (f && !"glossary".includes(f))) return { visible: false, active: false, count: 0 };
    const count = this.model.data(loaded, books).entries.length;
    const visible = count > 0;
    const active = this.app.workspace.getActiveViewOfType(GlossaryView)?.root === loaded.root;
    return { visible, active, count };
  }

  /** `addSep`: draw a divider above the row (the book's last row is not a separator). */
  render(body: HTMLElement, root: string, s: GlossaryRowState, addSep: boolean): void {
    if (!s.visible) return;
    const wrap = body.createDiv({ cls: "bookspaces-glossary" });
    if (addSep) wrap.createDiv({ cls: "bookspaces-sep" });
    const el = wrap.createDiv({ cls: "bookspaces-entry is-glossary-row" });
    el.style.setProperty("--bookspaces-depth", "0");
    if (s.active) el.addClass("is-active");
    el.createSpan({ cls: "bookspaces-entry-title", text: withCount("Glossary", s.count) });
    el.setAttr("title", "Every boldfaced term in this book, as a page");
    el.addEventListener("click", () => void openGlossary(this.app, root));
  }
}
