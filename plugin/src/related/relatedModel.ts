// Related pages of the page being shown: finds its book, asks the glossary for the terms of the book and of each Bookspace
// it imports, counts the pages of all of them (against that one union list) on demand and ranks them. Counts are kept per
// book shown (a book's own counts and its counts as an importer never mix). The snapshot is cached until something relevant changes; nothing is started until a page of a
// book with the option on is first asked for.

import { TFile, getAllTags, type App, type TAbstractFile } from "obsidian";
import { buildCorpus } from "../core/relatedCorpus";
import { rankRelated } from "../core/related";
import { relatedSettingsFor } from "../core/relatedSettings";
import { buildTermList } from "../core/relatedTerms";
import { GlossaryModel, importedBooks, type GlossaryEntry } from "../glossary";
import { bookLabel, loadedBooksNow, type LoadedBook } from "../vault/books";
import { bookPages, findManifests, isBookFile, owningRoot, pageTitle, rootOf } from "../vault/vaultIndex";
import { BookCounts, defaultScheduler, type PageRef, type Scheduler } from "./relatedCounts";
import type { RelatedSnapshot } from "./relatedTypes";

/** After an edit, the visible block waits this long for more edits before it looks again. */
export const EDIT_DELAY_MS = 500;

interface BookState {
  counts: BookCounts;
  /** The glossary lines the counts' term list was built from: the book's own, then each imported book's (the glossary memoises each list, so identity tells a change). */
  sources: GlossaryEntry[][] | null;
  display: ReadonlyMap<string, string>;
}

const isSummary = (f: TFile) => f.name.toLowerCase() === "summary.md";
const sigOf = (f: TFile) => `${f.stat?.mtime ?? 0}:${f.stat?.size ?? 0}`;

export class RelatedModel {
  private glossary: GlossaryModel;
  private states = new Map<string, BookState>();
  private memo = new Map<string, RelatedSnapshot>();
  private listeners = new Set<() => void>();
  private offs: (() => void)[] = [];
  private soonToken = 0;
  private disposed = false;

  constructor(private app: App, private schedule: Scheduler = defaultScheduler) {
    this.glossary = new GlossaryModel(app);
    this.offs.push(this.glossary.subscribe(() => this.poke()));
    this.offs.push(relatedSettingsFor(app).subscribe(() => this.poke())); // only the cut changes: counts stay
  }

  /** Call `cb` when what the block shows may have changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  /** Forget the cached snapshots and tell the listeners. */
  poke(): void {
    if (this.disposed) return;
    this.memo.clear();
    [...this.listeners].forEach((cb) => cb());
  }

  /** Like `poke`, after the edits stop for EDIT_DELAY_MS. */
  pokeSoon(): void {
    const token = ++this.soonToken;
    this.schedule(() => token === this.soonToken && this.poke(), EDIT_DELAY_MS);
  }

  /** Follow a vault event: a moved or deleted page keeps or drops its counts; an edit refreshes the block soon. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.glossary.fileEvent(kind, f, oldPath); // keeps this model's concepts feed current; the shared index treats a repeat as harmless
    if (kind === "rename" && oldPath) for (const s of this.states.values()) s.counts.moved(oldPath, f.path);
    else if (kind === "delete") for (const s of this.states.values()) s.counts.removed(f.path);
    if (this.states.size === 0 && this.listeners.size === 0) return;
    if (kind === "modify") this.pokeSoon();
    else this.poke();
  }

  /** Drop the counts of books whose option is now off or that are gone, and show the new state. Call after the books reload. */
  booksChanged(): void {
    const books = loadedBooksNow(this.app);
    for (const [root, s] of [...this.states]) {
      const b = books.find((x) => x.root === root);
      if (!b || !b.book.options.related) {
        s.counts.dispose();
        this.states.delete(root);
      }
    }
    this.poke();
  }

  /** Books that have counts in memory (for tests and measurements). */
  get indexedRoots(): string[] {
    return [...this.states.keys()];
  }

  dispose(): void {
    this.disposed = true;
    this.offs.forEach((off) => off());
    this.states.forEach((s) => s.counts.dispose());
    this.states.clear();
    this.memo.clear();
    this.listeners.clear();
  }

  /** What to show for the page at `path`. Asking for a page of a book with the option on is what starts the book's scan. */
  snapshotFor(path: string): RelatedSnapshot {
    const have = this.memo.get(path);
    if (have) return have;
    const snap = this.compute(path);
    this.memo.set(path, snap);
    return snap;
  }

  private compute(path: string): RelatedSnapshot {
    if (this.disposed) return { kind: "hidden" };
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || file.extension !== "md" || isBookFile(file.name)) return { kind: "hidden" };
    const books = loadedBooksNow(this.app);
    const root = owningRoot(findManifests(this.app).map(rootOf), path);
    const loaded = root === null ? undefined : books.find((b) => b.root === root);
    if (root === null || !loaded || !loaded.book.options.related) return { kind: "hidden" };
    // The corpus: this book's pages, then each imported Bookspace's (a page listed twice stays with the first).
    const imported = importedBooks(loaded, books);
    const corpus = buildCorpus([loaded, ...imported].map((b) => ({ root: b.root, pages: this.pagesOf(b, books) })));
    if (corpus.rootOf.get(path) !== root) return { kind: "hidden" };
    // The glossaries of every book of the corpus start (or continue) scanning; the counting waits for all of them.
    const lists = [loaded, ...imported].map((b) => this.glossary.ownEntries(b, books));
    if (lists.some((l) => l.loading)) return { kind: "waiting" };
    const sources = lists.map((l) => l.entries);
    const state = this.stateFor(root);
    if (!state.sources || state.sources.length !== sources.length || sources.some((e, i) => e !== state.sources![i])) {
      const list = buildTermList(sources.flat().map((e) => ({ term: e.term, aliasOf: e.aliasOf })));
      state.counts.setTerms(list); // a list with the same terms keeps the counts
      state.display = list.display;
      state.sources = sources;
    }
    state.counts.sync(corpus.pages.map((p) => ({ path: p.path, sig: sigOf(p) })));
    if (!state.counts.complete) return { kind: "indexing", ...state.counts.progress };
    const titles = new Map([loaded, ...imported].map((b) => [b.root, bookLabel(this.app, b)]));
    return this.rank(path, corpus.pages, corpus.rootOf, root, titles, state);
  }

  private pagesOf(loaded: LoadedBook, books: LoadedBook[]): TFile[] {
    return bookPages(this.app, loaded.root, books.map((b) => b.root), loaded.book.options.exclude).filter((f) => !isBookFile(f.name) && !isSummary(f));
  }

  private stateFor(root: string): BookState {
    let s = this.states.get(root);
    if (!s) {
      const counts = new BookCounts((p) => this.read(p), this.schedule, () => this.poke());
      this.states.set(root, (s = { counts, sources: null, display: new Map() }));
    }
    return s;
  }

  /** The one way pages are read: the vault's in-memory cache (the glossary has just read every page through it). */
  private async read(path: string): Promise<string> {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? this.app.vault.cachedRead(f) : "";
  }

  /** `rootOf`: the book each page belongs to; `titles`: book root to the title shown on a row from another book. */
  private rank(path: string, pages: TFile[], rootOf: ReadonlyMap<string, string>, own: string, titles: ReadonlyMap<string, string>, state: BookState): RelatedSnapshot {
    const counts = new Map(pages.map((p) => [p.path, state.counts.countsOf(p.path) ?? new Map<string, number>()]));
    const links = this.app.metadataCache.resolvedLinks ?? {};
    // Tags boost only pages of this book: pages of an imported Bookspace get no tag entry, so they never share one.
    const tags = new Map(
      pages.filter((p) => rootOf.get(p.path) === own).map((p) => {
        const cache = this.app.metadataCache.getFileCache(p);
        return [p.path, new Set((cache ? (getAllTags(cache) ?? []) : []).map((t) => t.toLowerCase()))] as const;
      }),
    );
    const { pages: limit, terms: maxTerms } = relatedSettingsFor(this.app).get();
    const ranked = rankRelated({
      limit,
      maxTerms,
      current: path,
      pages: counts,
      linked: (other) => !!links[path]?.[other] || !!links[other]?.[path],
      tags,
      display: state.display,
    });
    const byPath = new Map(pages.map((p) => [p.path, p]));
    return { kind: "ready", rows: ranked.map((r) => {
      const from = rootOf.get(r.path)!;
      return { path: r.path, title: pageTitle(this.app, byPath.get(r.path)!), shared: r.shared, linked: r.linked, score: r.score, ...(from === own ? {} : { book: titles.get(from) ?? from }) };
    }) };
  }
}
