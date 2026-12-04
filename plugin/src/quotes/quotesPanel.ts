// The panel's Quotes row: a plain clickable row below the Tags row that opens the Quotes page.

import type { App } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { openQuotes } from "./quotesOpen";
import { QuotesView } from "./quotesView";

export interface QuotesRowState {
  visible: boolean;
  active: boolean;
}

export class QuotesPanel {
  constructor(private app: App) {}

  /** Shown when the option is on; while filtering, only if the filter matches "quotes". */
  show(loaded: LoadedBook, filter: string): QuotesRowState {
    const f = filter.trim().toLowerCase();
    if (!loaded.book.options.quotes || (f && !"quotes".includes(f))) return { visible: false, active: false };
    return { visible: true, active: this.app.workspace.getActiveViewOfType(QuotesView)?.qtRoot === loaded.root };
  }

  /** `addSep`: draw a divider above the row (not when the Glossary or Tags row above already has one, or the book ends in a separator). */
  render(body: HTMLElement, root: string, s: QuotesRowState, addSep: boolean): void {
    if (!s.visible) return;
    const wrap = body.createDiv({ cls: "bookspaces-quotes" });
    if (addSep) wrap.createDiv({ cls: "bookspaces-sep" });
    const el = wrap.createDiv({ cls: "bookspaces-entry is-glossary-row is-quotes-row" });
    el.style.setProperty("--bookspaces-depth", "0");
    if (s.active) el.addClass("is-active");
    el.createSpan({ cls: "bookspaces-entry-title", text: "Quotes" });
    el.setAttr("title", "Every quote in this book");
    el.addEventListener("click", () => void openQuotes(this.app, root));
  }
}
