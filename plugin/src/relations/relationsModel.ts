// Relations of a book (SPEC 6n): asks the glossary for the terms of the book (aliases and concepts included) and of each
// Bookspace it imports, builds the resolver, reads the relations of every page of the book (and of no imported book: an
// imported Bookspace brings its terms, never its lists) and keeps one RelationGraph per book. Nothing is started until a book
// with the option on is first asked for; nothing is stored on disk.

import { TFile, type App, type TAbstractFile } from "obsidian";
import { RelationGraph, effectiveLeadIns, resolverOf, type LeadInPattern, type TermKey } from "../core/relations";
import { relationSettingsFor } from "../core/relationSettings";
import { buildTermList, type TermList } from "../core/relatedTerms";
import { GlossaryModel, importedBooks, isAlias, type GlossaryEntry, type ImportedFrom } from "../glossary";
import { bookLabel, loadedBooksNow } from "../vault/books";
import { bookPages, isBookFile } from "../vault/vaultIndex";
import { RelationsIndex, defaultScheduler, type Scheduler } from "./relationsIndex";

/** After an edit, the view waits this long for more edits before it looks again. */
export const EDIT_DELAY_MS = 500;

export type RelationsStatus =
  /** The book is not known (no such book, or the books are not loaded yet). */
  | { kind: "unknown" }
  /** The option is off: nothing is scanned. */
  | { kind: "off" }
  /** The glossary (the terms) is still being read. */
  | { kind: "waiting" }
  | { kind: "indexing"; done: number; total: number }
  | { kind: "ready" };

/** A term of the book: its key, its spelling and its Glossary line (the main term's, never an alias's). */
export interface TermInfo {
  key: TermKey;
  term: string;
  entry: GlossaryEntry;
}

interface BookState {
  index: RelationsIndex;
  sources: GlossaryEntry[][] | null;
  list: TermList | null;
  terms: TermInfo[];
  graph: RelationGraph | null;
  graphVersion: number;
}

const isSummary = (f: TFile) => f.name.toLowerCase() === "summary.md";
const sigOf = (f: TFile) => `${f.stat?.mtime ?? 0}:${f.stat?.size ?? 0}`;
const EMPTY = new RelationGraph([]);

export class RelationsModel {
  private glossary: GlossaryModel;
  private states = new Map<string, BookState>();
  private memo = new Map<string, RelationsStatus>();
  private listeners = new Set<() => void>();
  private offs: (() => void)[] = [];
  private patterns: { signature: string; list: LeadInPattern[] };
  private soonToken = 0;
  private disposed = false;

  constructor(private vaultApp: App, private schedule: Scheduler = defaultScheduler) {
    this.glossary = new GlossaryModel(vaultApp);
    this.offs.push(this.glossary.subscribe(() => this.poke()));
    const settings = relationSettingsFor(vaultApp);
    this.patterns = this.patternsOf();
    // A change of the patterns reads every page again, but only a view that asks (`status`) starts it.
    this.offs.push(settings.subscribe(() => { this.patterns = this.patternsOf(); this.poke(); }));
  }

  private patternsOf(): { signature: string; list: LeadInPattern[] } {
    const list = effectiveLeadIns(relationSettingsFor(this.vaultApp).get()).patterns;
    return { signature: list.map((p) => `${p.relation}\u0000${p.source}`).join("\u0001"), list };
  }

  /** Call `cb` when what the view shows may have changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  /** Forget the cached statuses and tell the listeners. */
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

  /** Follow a vault event: a moved or deleted page drops its relations; an edit refreshes the view soon. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.glossary.fileEvent(kind, f, oldPath);
    if (kind === "rename" && oldPath) for (const s of this.states.values()) s.index.removed(oldPath);
    else if (kind === "delete") for (const s of this.states.values()) s.index.removed(f.path);
    if (this.states.size === 0 && this.listeners.size === 0) return;
    if (kind === "modify") this.pokeSoon();
    else this.poke();
  }

  /** Drop the books whose option is now off or that are gone, and show the new state. Call after the books reload. */
  booksChanged(): void {
    const books = loadedBooksNow(this.vaultApp);
    for (const [root, s] of [...this.states]) {
      const b = books.find((x) => x.root === root);
      if (!b || !b.book.options.relations) {
        s.index.dispose();
        this.states.delete(root);
      }
    }
    this.poke();
  }

  /** Books that have relations in memory (for tests and measurements). */
  get indexedRoots(): string[] {
    return [...this.states.keys()];
  }

  /** The books whose pages are being or have been read, and the reads made (for tests). */
  readsOf(root: string): number {
    return this.states.get(root)?.index.reads ?? 0;
  }

  dispose(): void {
    this.disposed = true;
    this.offs.forEach((off) => off());
    this.states.forEach((s) => s.index.dispose());
    this.states.clear();
    this.memo.clear();
    this.listeners.clear();
  }

  /** Where the book at `root` stands. Asking for a book with the option on is what starts its scan. */
  status(root: string): RelationsStatus {
    const have = this.memo.get(root);
    if (have) return have;
    const s = this.compute(root);
    this.memo.set(root, s);
    return s;
  }

  /** The graph of the book at `root`, from the pages read so far (empty while nothing is read, or when the option is off). */
  graphFor(root: string): RelationGraph {
    const kind = this.status(root).kind;
    const s = this.states.get(root);
    if (!s || kind === "off" || kind === "unknown") return EMPTY;
    if (!s.graph || s.graphVersion !== s.index.version) {
      s.graph = new RelationGraph(s.index.all());
      s.graphVersion = s.index.version;
    }
    return s.graph;
  }

  /** The terms of the book (own, then imported ones not defined by it), sorted; empty until the glossary is read. */
  termsOf(root: string): TermInfo[] {
    return this.status(root).kind === "off" ? [] : (this.states.get(root)?.terms ?? []);
  }

  /** The term list (matcher and alias folding) the resolver was built from; null until the glossary is read. */
  termList(root: string): TermList | null {
    return this.status(root).kind === "off" ? null : (this.states.get(root)?.list ?? null);
  }

  private compute(root: string): RelationsStatus {
    if (this.disposed) return { kind: "unknown" };
    const books = loadedBooksNow(this.vaultApp);
    const loaded = books.find((b) => b.root === root);
    if (!loaded) return { kind: "unknown" };
    if (!loaded.book.options.relations) return { kind: "off" };
    const from = [loaded, ...importedBooks(loaded, books)];
    const lists = from.map((b) => this.glossary.ownEntries(b, books));
    const state = this.stateFor(root);
    if (lists.some((l) => l.loading)) return { kind: "waiting" };
    const sources = lists.map((l) => l.entries);
    if (!state.sources || state.sources.length !== sources.length || sources.some((e, i) => e !== state.sources![i])) {
      const all = sources.flat();
      const list = buildTermList(all.map((e) => ({ term: e.term, aliasOf: e.aliasOf })));
      state.list = list;
      // An imported line says which book it is from (the view opens it in that book, not in this book's Glossary).
      state.terms = termsOf(sources.flatMap((es, i) => (i === 0 ? es : tagImported(es, { root: from[i].root, title: bookLabel(this.vaultApp, from[i]), glossary: from[i].book.options.glossary }))));
      state.index.setResolver(list.signature, resolverOf(list)); // a list with the same terms keeps the relations
      state.sources = sources;
    }
    const pages = bookPages(this.vaultApp, loaded.root, books.map((b) => b.root), loaded.book.options.exclude).filter((f) => !isBookFile(f.name) && !isSummary(f));
    state.index.setPatterns(this.patterns.signature, this.patterns.list);
    state.index.sync(pages.map((p) => ({ path: p.path, sig: sigOf(p) })));
    if (!state.index.complete) return { kind: "indexing", ...state.index.progress };
    return { kind: "ready" };
  }

  private stateFor(root: string): BookState {
    let s = this.states.get(root);
    if (!s) {
      const index = new RelationsIndex((p) => this.read(p), this.schedule, () => this.poke());
      this.states.set(root, (s = { index, sources: null, list: null, terms: [], graph: null, graphVersion: -1 }));
    }
    return s;
  }

  /** The one way pages are read: the vault's in-memory cache (the glossary has just read every page through it). */
  private async read(path: string): Promise<string> {
    const f = this.vaultApp.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? this.vaultApp.vault.cachedRead(f) : "";
  }
}

const tagImported = (entries: GlossaryEntry[], from: ImportedFrom): GlossaryEntry[] => entries.map((e) => ({ ...e, fromBook: from }));

/** One TermInfo per main term; the first line that spells it (the book's own before an imported one) is the entry. */
function termsOf(lines: GlossaryEntry[]): TermInfo[] {
  const out = new Map<TermKey, TermInfo>();
  for (const e of lines) {
    const key = e.term.toLowerCase();
    if (!isAlias(e) && !out.has(key)) out.set(key, { key, term: e.term, entry: e });
  }
  return [...out.values()].sort((a, b) => a.term.localeCompare(b.term));
}
