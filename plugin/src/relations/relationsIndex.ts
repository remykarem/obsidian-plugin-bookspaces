// The relations of each page of one book, kept in memory only and keyed by the page's signature (mtime and size), like the
// counts of Related pages. Pages are read in small batches between yields, through the `read` function the caller gives
// (the vault's cachedRead), so opening the view never blocks the UI, on a phone included.

import { BUILTIN_LEAD_INS, extractRelations, type LeadInPattern, type Relation, type Resolve } from "../core/relations";

/** Runs `cb` once, about `delayMs` later, without blocking the UI. The default is `setTimeout`, which works on mobile; tests pass a fake. */
export type Scheduler = (cb: () => void, delayMs: number) => void;
export const defaultScheduler: Scheduler = (cb, delayMs) => void setTimeout(cb, delayMs);

/** Pages read per tick before yielding. */
export const BATCH_PAGES = 20;

/** A page and the signature of its text as the file system knows it. */
export interface PageRef {
  path: string;
  sig: string;
}

interface Done {
  sig: string;
  relations: Relation[];
}

export class RelationsIndex {
  private done = new Map<string, Done>();
  private queue = new Map<string, PageRef>();
  private order: string[] = [];
  private resolver: { signature: string; resolve: Resolve } | null = null;
  private patterns: { signature: string; list: readonly LeadInPattern[] } = { signature: "", list: BUILTIN_LEAD_INS };
  private running = false;
  private disposed = false;
  /** Bumped whenever the set of relations changes: a graph built at another version is stale. */
  version = 0;
  /** Pages extracted so far, for tests and measurements. */
  reads = 0;

  constructor(private readText: (path: string) => Promise<string>, private schedule: Scheduler, private changed: () => void) {}

  /** The terms changed: every page is read again. The same signature changes nothing. */
  setResolver(signature: string, resolve: Resolve): void {
    if (this.resolver?.signature === signature) return;
    this.resolver = { signature, resolve };
    this.done.clear();
    this.queue.clear();
    this.version++;
  }

  /** The lead-in patterns changed (the settings): every page is read again. The same signature changes nothing. */
  setPatterns(signature: string, list: readonly LeadInPattern[]): void {
    if (this.patterns.signature === signature) return;
    this.patterns = { signature, list };
    this.done.clear();
    this.queue.clear();
    this.version++;
  }

  /** The pages the book has now: pages that left are dropped, a new or changed page is queued (a changed page keeps its old relations until the new ones land). */
  sync(pages: PageRef[]): void {
    this.order = pages.map((p) => p.path);
    const here = new Set(this.order);
    for (const p of [...this.done.keys()]) if (!here.has(p) && this.done.delete(p)) this.version++;
    for (const p of [...this.queue.keys()]) if (!here.has(p)) this.queue.delete(p);
    for (const ref of pages) if (this.done.get(ref.path)?.sig !== ref.sig) this.queue.set(ref.path, ref);
    this.pump();
  }

  get progress(): { done: number; total: number } {
    return { done: Math.min(this.done.size, this.order.length), total: this.order.length };
  }

  /** Every page has relations (a changed page's stale ones included: the new ones land shortly). */
  get complete(): boolean {
    return this.resolver !== null && this.done.size >= this.order.length;
  }

  /** All the relations read so far, page by page in book order. */
  all(): Relation[] {
    return this.order.flatMap((p) => this.done.get(p)?.relations ?? []);
  }

  /** A page was deleted or moved: its relations go (a moved page is read again under its new path, as its sources name the path). */
  removed(path: string): void {
    this.queue.delete(path);
    if (this.done.delete(path)) this.version++;
  }

  dispose(): void {
    this.disposed = true;
    this.done.clear();
    this.queue.clear();
  }

  private pump(): void {
    if (this.running || this.disposed || !this.queue.size || !this.resolver) return;
    this.running = true;
    this.schedule(() => void this.tick(), 0);
  }

  private async tick(): Promise<void> {
    const resolver = this.resolver;
    const patterns = this.patterns;
    for (const ref of [...this.queue.values()].slice(0, BATCH_PAGES)) {
      let text = "";
      try {
        text = await this.readText(ref.path);
      } catch {
        text = "";
      }
      if (this.disposed || this.resolver !== resolver || this.patterns !== patterns) break; // the terms or patterns changed under the batch: what it read is not wanted
      this.queue.delete(ref.path);
      this.reads++;
      this.done.set(ref.path, { sig: ref.sig, relations: extractRelations(text, ref.path, resolver!.resolve, patterns.list) });
      this.version++;
    }
    this.running = false;
    if (this.disposed) return;
    this.changed();
    this.pump();
  }
}
