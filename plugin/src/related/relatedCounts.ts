// The per-page term counts of one book, kept in memory only: counted in small batches between yields, so opening
// a page never blocks. Pages are read through the `read` function the caller gives (the vault's cachedRead), never
// by a reader of its own.

import type { Counts } from "../core/related";
import { countTerms, type TermList } from "../core/relatedTerms";

/** Runs `cb` once, about `delayMs` later, without blocking the UI. The default is `setTimeout`, which works on mobile; tests pass a fake. */
export type Scheduler = (cb: () => void, delayMs: number) => void;
export const defaultScheduler: Scheduler = (cb, delayMs) => void setTimeout(cb, delayMs);

/** Pages counted per tick before yielding. */
export const BATCH_PAGES = 20;

/** A page and the signature of its text as the file system knows it (mtime and size). */
export interface PageRef {
  path: string;
  sig: string;
}

interface Counted {
  sig: string;
  counts: Counts;
}

export class BookCounts {
  private counted = new Map<string, Counted>();
  private queue = new Map<string, PageRef>();
  private list: TermList | null = null;
  private pages = 0;
  private running = false;
  private disposed = false;
  /** Pages counted from disk or memory, for tests and measurements. */
  reads = 0;

  constructor(private read: (path: string) => Promise<string>, private schedule: Scheduler, private changed: () => void) {}

  /** The signature of the term list the counts were made with ("" before the first list). */
  get termSignature(): string {
    return this.list?.signature ?? "";
  }

  /** The list changed: every count is discarded and the book is counted again. The same list changes nothing. */
  setTerms(list: TermList): void {
    if (this.list?.signature === list.signature) return;
    this.list = list;
    this.counted.clear();
    this.queue.clear();
  }

  /**
   * The pages the book has now. Counts of pages that left are dropped; a page that is new or whose signature changed is queued
   * (a changed page keeps its old counts until the new ones land). Starts the counting when something is queued.
   */
  sync(pages: PageRef[]): void {
    this.pages = pages.length;
    const here = new Set(pages.map((p) => p.path));
    for (const p of [...this.counted.keys()]) if (!here.has(p)) this.counted.delete(p);
    for (const p of [...this.queue.keys()]) if (!here.has(p)) this.queue.delete(p);
    for (const ref of pages) if (this.counted.get(ref.path)?.sig !== ref.sig) this.queue.set(ref.path, ref);
    this.pump();
  }

  /** Counted pages and the page total, for the "Indexing 34 / 120 pages…" line. */
  get progress(): { done: number; total: number } {
    return { done: Math.min(this.counted.size, this.pages), total: this.pages };
  }

  /** Every page has counts (stale ones included: the new counts land shortly). */
  get complete(): boolean {
    return this.list !== null && this.pages > 0 && this.counted.size >= this.pages;
  }

  countsOf(path: string): Counts | undefined {
    return this.counted.get(path)?.counts;
  }

  /** A page moved: keep its counts (same text) under the new path. */
  moved(from: string, to: string): void {
    const c = this.counted.get(from);
    this.counted.delete(from);
    this.queue.delete(from);
    if (c) this.counted.set(to, c);
  }

  removed(path: string): void {
    this.counted.delete(path);
    this.queue.delete(path);
  }

  dispose(): void {
    this.disposed = true;
    this.counted.clear();
    this.queue.clear();
  }

  private pump(): void {
    if (this.running || this.disposed || !this.queue.size || !this.list) return;
    this.running = true;
    this.schedule(() => void this.tick(), 0);
  }

  private async tick(): Promise<void> {
    const list = this.list;
    const batch = [...this.queue.values()].slice(0, BATCH_PAGES);
    for (const ref of batch) {
      let text = "";
      try {
        text = await this.read(ref.path);
      } catch {
        text = "";
      }
      if (this.disposed || this.list !== list) break; // the term list changed under the batch: its counts are not wanted
      this.queue.delete(ref.path);
      this.reads++;
      this.counted.set(ref.path, { sig: ref.sig, counts: countTerms(text, list!) });
    }
    this.running = false;
    if (this.disposed) return;
    this.changed();
    this.pump();
  }
}
