// The Quotes per-page cache: a page's quotes are read from its text once, until it changes.

import type { App, TFile } from "obsidian";
import { extractQuotes, type Quote } from "../core/quotes";

export class QuotesIndex {
  private cache = new Map<string, Quote[]>();
  /** Bumped by every invalidation, so a read that was overtaken by an edit is not remembered. */
  private epoch = 0;
  /** Pages read from disk, for tests and measurements. */
  reads = 0;

  constructor(private app: App) {}

  /** The page's quotes; read once until the page changes. Empty when the page cannot be read. */
  async quotesOf(f: TFile): Promise<Quote[]> {
    const known = this.cache.get(f.path);
    if (known) return known;
    const epoch = this.epoch;
    let found: Quote[];
    try {
      found = extractQuotes(await this.app.vault.cachedRead(f));
    } catch {
      return [];
    }
    this.reads++;
    if (epoch === this.epoch) this.cache.set(f.path, found);
    return found;
  }

  /** The page changed (modified, deleted): read it again next time. */
  invalidate(path: string): void {
    this.cache.delete(path);
    this.epoch++;
  }
  moved(from: string, to: string): void {
    this.cache.delete(from);
    this.cache.delete(to);
    this.epoch++;
  }
  clear(): void {
    this.cache.clear();
    this.epoch++;
  }
}

const shared = new WeakMap<object, QuotesIndex>();

/** One quote cache per app. */
export function quotesIndexFor(app: App): QuotesIndex {
  let i = shared.get(app);
  if (!i) shared.set(app, (i = new QuotesIndex(app)));
  return i;
}
