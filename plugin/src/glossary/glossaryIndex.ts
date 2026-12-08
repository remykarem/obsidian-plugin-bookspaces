// The glossary's per-page term cache: lazy, chunked scanning, rescans only changed files.

import type { App, TFile } from "obsidian";
import { extractTerms, type Term } from "./glossaryExtract";
import { settingsFor } from "./glossarySettings";

interface Cached {
  /** mtime, size and pattern set when scanned; "" marks it stale. */
  key: string;
  terms: Term[];
}

export const CHUNK_FILES = 8;
export const CHUNK_MS = 8;

const keyOf = (f: TFile, patterns: string) => `${f.stat?.mtime ?? 0}:${f.stat?.size ?? 0}|${patterns}`;
const signature = (terms: Term[]) => terms.map((t) => `${t.term}\u0001${t.sentence}\u0001${t.aliasOf ?? ""}\u0001${t.aliases?.join("\u0003") ?? ""}`).join("\u0002");
const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

export class GlossaryIndex {
  private cache = new Map<string, Cached>();
  private queue = new Map<string, TFile>();
  private running = false;
  private dirty = false;
  /** Files read from disk, for tests and measurements. */
  scanned = 0;
  /** Bumped whenever cached terms change. */
  version = 0;

  private listeners = new Set<() => void>();

  constructor(private app: App) {}

  private get settings() {
    return settingsFor(this.app).compiled();
  }

  /** Call `cb` when scanning changed some page's terms. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  /** The cached terms of `pages`; stale or unseen pages are queued for a scan. `loading`: some page has no terms yet. */
  collect(pages: TFile[]): { terms: Map<string, Term[]>; loading: boolean } {
    const terms = new Map<string, Term[]>();
    const patterns = this.settings.key;
    let loading = false;
    for (const f of pages) {
      const c = this.cache.get(f.path);
      if (c) terms.set(f.path, c.terms);
      else loading = true;
      if (!c || c.key !== keyOf(f, patterns)) this.queue.set(f.path, f);
    }
    if (this.queue.size && !this.running) void this.run();
    return { terms, loading };
  }

  /** Something other than a page scan changed what the glossary lists (the concepts file): bump the version and tell the listeners. */
  touch(): void {
    this.version++;
    this.listeners.forEach((cb) => cb());
  }

  /** A page already scanned changed: rescan it now; the panel redraws only if its terms differ. */
  modified(f: TFile): void {
    const c = this.cache.get(f.path);
    if (!c) return;
    c.key = "";
    this.queue.set(f.path, f);
    if (!this.running) void this.run();
  }
  moved(from: string, to: string): void {
    const c = this.cache.get(from);
    this.cache.delete(from);
    if (c) this.cache.set(to, c);
    this.version++;
  }
  removed(path: string): void {
    this.cache.delete(path);
    this.queue.delete(path);
    this.version++;
  }

  private async run(): Promise<void> {
    this.running = true;
    try {
      while (this.queue.size) {
        const t0 = Date.now();
        for (let n = 0; n < CHUNK_FILES && this.queue.size && Date.now() - t0 < CHUNK_MS; n++) {
          const [path, f] = this.queue.entries().next().value as [string, TFile];
          this.queue.delete(path);
          await this.scan(f);
        }
        await yieldToUi();
      }
    } finally {
      this.running = false;
    }
    if (this.dirty) {
      this.dirty = false;
      this.listeners.forEach((cb) => cb());
    }
  }

  private async scan(f: TFile): Promise<void> {
    if (!this.app.vault.getAbstractFileByPath(f.path)) return;
    let terms: Term[] = [];
    const { compiled, key: patterns } = this.settings;
    const key = keyOf(f, patterns);
    try {
      terms = extractTerms(await this.app.vault.cachedRead(f), compiled);
    } catch {
      terms = [];
    }
    this.scanned++;
    const was = this.cache.get(f.path);
    if (!was || signature(was.terms) !== signature(terms)) this.dirty = true;
    this.cache.set(f.path, { key, terms });
    this.version++;
  }
}

const shared = new WeakMap<object, GlossaryIndex>();

/** One term cache per app, shared by the panel row and the Glossary page. */
export function indexFor(app: App): GlossaryIndex {
  let i = shared.get(app);
  if (!i) shared.set(app, (i = new GlossaryIndex(app)));
  return i;
}
