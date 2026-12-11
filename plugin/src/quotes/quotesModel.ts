// The Quotes page's data for one book: every quote of its linked pages, in navigation order.

import { TFile, type App, type TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { bookPageCrumbs } from "../core/tags";
import { pageQuotes, type PageQuote } from "../core/quotes";
import { isBookFile, makeDisplayTitle, makeResolver, pageTitle } from "../vault/vaultIndex";
import { quotesIndexFor } from "./quotesIndex";
import { quotesInboxPath, readInboxQuotes } from "./quotesInboxIo";

/** The grey line of an inbox quote. */
export const INBOX_SOURCE = "Inbox";

export class QuotesModel {
  private index = quotesIndexFor(this.app);

  constructor(private app: App) {}

  /** Follow a vault event. Redrawing is up to the caller. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    if (kind === "rename" && oldPath) this.index.moved(oldPath, f.path);
    else if (kind === "delete" || kind === "modify") this.index.invalidate(f.path);
  }

  /** Obsidian re-indexed everything: forget all cached quotes. */
  reset(): void {
    this.index.clear();
  }

  /** The book's quotes in book order, then in page order, then the inbox's in file order. Empty when the option is off. */
  async quotes(loaded: LoadedBook): Promise<PageQuote[]> {
    if (!loaded.book.options.quotes) return [];
    const { manifest, book } = loaded;
    const crumbs = bookPageCrumbs(book, makeResolver(this.app, manifest), makeDisplayTitle(this.app, manifest));
    const pages = await Promise.all(
      crumbs.map(async (c) => {
        const f = this.app.vault.getAbstractFileByPath(c.path);
        if (!(f instanceof TFile) || f.extension !== "md" || isBookFile(f.name)) return [];
        return pageQuotes({ ...c, title: pageTitle(this.app, f) }, await this.index.quotesOf(f));
      }),
    );
    const inbox = (await readInboxQuotes(this.app, loaded.root)).map(
      (q): PageQuote => ({ ...q, path: quotesInboxPath(loaded.root), origin: "inbox", source: INBOX_SOURCE }),
    );
    return [...pages.flat(), ...inbox];
  }
}
