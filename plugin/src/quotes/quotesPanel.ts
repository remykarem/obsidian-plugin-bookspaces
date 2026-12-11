// The panel's Quotes row: a plain clickable row below the Tags row that opens the Quotes page.

import type { App, TAbstractFile } from "obsidian";
import { QUOTES_NAME } from "../core/manifestName";
import { AsyncCount, withCount } from "../core/asyncCount";
import { QuotesModel } from "./quotesModel";
import type { LoadedBook } from "../vault/books";
import { openQuotes } from "./quotesOpen";
import { QuotesView } from "./quotesView";

export interface QuotesRowState {
  visible: boolean;
  active: boolean;
  count: number | null;
}

export class QuotesPanel {
  private model: QuotesModel;
  private counts: AsyncCount;

  constructor(private app: App, private host: { refreshSoon(): void }) {
    this.model = new QuotesModel(app);
    this.counts = new AsyncCount(() => host.refreshSoon());
  }

  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.model.fileEvent(kind, f, oldPath);
    this.counts.invalidateAll(); // any page may hold quotes
    if (f.name === QUOTES_NAME) this.host.refreshSoon(); // the inbox changed: the count in the row
  }

  reset(): void {
    this.model.reset();
    this.counts.invalidateAll();
  }

  /** Shown when the option is on; while filtering, only if the filter matches "quotes". */
  show(loaded: LoadedBook, filter: string): QuotesRowState {
    const f = filter.trim().toLowerCase();
    if (!loaded.book.options.quotes || (f && !"quotes".includes(f))) return { visible: false, active: false, count: null };
    const count = this.counts.get(loaded.root, async () => (await this.model.quotes(loaded)).length);
    return { visible: true, active: this.app.workspace.getActiveViewOfType(QuotesView)?.qtRoot === loaded.root, count };
  }

  /** `addSep`: draw a divider above the row (not when the Glossary or Tags row above already has one, or the book ends in a separator). */
  render(body: HTMLElement, root: string, s: QuotesRowState, addSep: boolean): void {
    if (!s.visible) return;
    const wrap = body.createDiv({ cls: "bookspaces-quotes" });
    if (addSep) wrap.createDiv({ cls: "bookspaces-sep" });
    const el = wrap.createDiv({ cls: "bookspaces-entry is-glossary-row is-quotes-row" });
    el.style.setProperty("--bookspaces-depth", "0");
    if (s.active) el.addClass("is-active");
    el.createSpan({ cls: "bookspaces-entry-title", text: withCount("Quotes", s.count) });
    el.setAttr("title", "Every quote in this book");
    el.addEventListener("click", () => void openQuotes(this.app, root));
  }
}
