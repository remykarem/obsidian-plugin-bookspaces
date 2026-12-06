// Which of a set of terms each page mentions, read lazily and cached per page (like the concepts file: a read, then a
// notification through the glossary index). Used for the Glossary page's "From <book>" tab.

import { TFile, type App } from "obsidian";
import { mentionedKeys } from "../core/pageMentions";
import type { TermMatcher } from "../core/termMatcher";
import type { GlossaryIndex } from "./glossaryIndex";

interface Cached {
  /** mtime and size of the page when read. */
  stamp: string;
  /** The term set it was read for. */
  terms: string;
  keys: Set<string>;
  matcher: TermMatcher;
}

const stampOf = (f: TFile) => `${f.stat?.mtime ?? 0}:${f.stat?.size ?? 0}`;
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

export class MentionsFeed {
  private cache = new Map<string, Cached>();
  private queue = new Map<string, { f: TFile; terms: string; matcher: TermMatcher }>();
  private running = false;
  private changed = false;

  constructor(private app: App, private index: GlossaryIndex) {}

  /** The term keys each of `files` mentions as last read for the term set `terms`; stale or unread pages are queued and the index notifies when they land. */
  of(files: TFile[], terms: string, matcher: TermMatcher): { keys: Map<string, Set<string>>; loading: boolean } {
    const keys = new Map<string, Set<string>>();
    let loading = false;
    for (const f of files) {
      const c = this.cache.get(f.path);
      if (c && c.terms === terms) keys.set(f.path, c.keys);
      if (!c || c.terms !== terms || c.stamp !== stampOf(f)) {
        if (!c || c.terms !== terms) loading = true;
        this.queue.set(f.path, { f, terms, matcher });
      }
    }
    if (this.queue.size && !this.running) void this.run();
    return { keys, loading: loading || this.queue.size > 0 };
  }

  /** A vault event: a page already read is read again (the tab redraws only if what it mentions differs); a gone page is forgotten. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: { path: string }, oldPath?: string): void {
    if (kind === "delete") this.drop(f.path);
    else if (kind === "rename" && oldPath) this.drop(oldPath);
    else if (kind === "modify") {
      const c = this.cache.get(f.path);
      const file = this.app.vault.getAbstractFileByPath(f.path);
      if (c && file instanceof TFile) {
        this.queue.set(f.path, { f: file, terms: c.terms, matcher: c.matcher });
        if (!this.running) void this.run();
      }
    }
  }

  private drop(path: string): void {
    this.queue.delete(path);
    if (this.cache.delete(path)) this.index.touch();
  }

  private async run(): Promise<void> {
    this.running = true;
    try {
      let n = 0;
      while (this.queue.size) {
        const [path, job] = this.queue.entries().next().value!;
        this.queue.delete(path);
        await this.read(job.f, job.terms, job.matcher);
        if (++n % 8 === 0) await new Promise<void>((r) => setTimeout(r, 0));
      }
    } finally {
      this.running = false;
    }
    if (this.changed) {
      this.changed = false;
      this.index.touch();
    }
  }

  private async read(f: TFile, terms: string, matcher: TermMatcher): Promise<void> {
    if (!this.app.vault.getAbstractFileByPath(f.path)) return;
    let keys = new Set<string>();
    const stamp = stampOf(f);
    try {
      keys = mentionedKeys(await this.app.vault.cachedRead(f), matcher);
    } catch {
      keys = new Set();
    }
    const was = this.cache.get(f.path);
    this.cache.set(f.path, { stamp, terms, keys, matcher });
    if (!was || was.terms !== terms || !same(was.keys, keys)) this.changed = true;
  }
}
