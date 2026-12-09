// The panel's Concepts row: a plain clickable row below the Quotes row that opens the Concepts page.

import type { App, TAbstractFile } from "obsidian";
import { AsyncCount, withCount } from "../core/asyncCount";
import { ConceptsModel } from "./conceptsModel";
import type { LoadedBook } from "../vault/books";
import { openConcepts } from "./conceptsOpen";
import { ConceptsView } from "./conceptsView";

export interface ConceptsRowState {
  visible: boolean;
  active: boolean;
  count: number | null;
}

export class ConceptsPanel {
  private model: ConceptsModel;
  private counts: AsyncCount;

  constructor(private app: App, host: { refreshSoon(): void }) {
    this.model = new ConceptsModel(app);
    this.counts = new AsyncCount(() => host.refreshSoon());
  }

  /** Any vault change may be to the concepts file (or a rename of it): recount on the next draw. */
  fileEvent(_kind: "create" | "modify" | "rename" | "delete", _f: TAbstractFile, _oldPath?: string): void {
    this.counts.invalidateAll();
  }

  /** Shown when the option is on; while filtering, only if the filter matches "concepts". */
  show(loaded: LoadedBook, filter: string): ConceptsRowState {
    const f = filter.trim().toLowerCase();
    if (!loaded.book.options.concepts || (f && !"concepts".includes(f))) return { visible: false, active: false, count: null };
    const count = this.counts.get(loaded.root, async () => (await this.model.list(loaded)).length);
    return { visible: true, active: this.app.workspace.getActiveViewOfType(ConceptsView)?.cnRoot === loaded.root, count };
  }

  /** `addSep`: draw a divider above the row (not when a generated row above already has one, or the book ends in a separator). */
  render(body: HTMLElement, root: string, s: ConceptsRowState, addSep: boolean): void {
    if (!s.visible) return;
    const wrap = body.createDiv({ cls: "bookspaces-concepts" });
    if (addSep) wrap.createDiv({ cls: "bookspaces-sep" });
    const el = wrap.createDiv({ cls: "bookspaces-entry is-glossary-row is-concepts-row" });
    el.style.setProperty("--bookspaces-depth", "0");
    if (s.active) el.addClass("is-active");
    el.createSpan({ cls: "bookspaces-entry-title", text: withCount("Concepts", s.count) });
    el.setAttr("title", "The terms kept in this book's concepts file");
    el.addEventListener("click", () => void openConcepts(this.app, root));
  }
}
