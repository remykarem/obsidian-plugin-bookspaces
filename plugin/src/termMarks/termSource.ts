// Which terms to mark on a page: the glossary terms of the book that owns it, as one matcher per
// book. The terms come from the glossary index (nothing is scanned here); the matcher is rebuilt
// only when the term set, the book or the page list changed.

import type { App, TAbstractFile } from "obsidian";
import { buildMatcher, type TermMatcher } from "../core/termMatcher";
import { GlossaryModel, importedBooks, indexFor, mergeEntries, settingsFor, type GlossaryEntry } from "../glossary";
import { bookLabel, loadedBooksNow } from "../vault/books";
import { findManifests, isBookFile, owningRoot, rootOf } from "../vault/vaultIndex";
import { termMarksFor } from "./termMarksSettings";

/** The terms of one book. */
export interface BookTerms {
  root: string;
  matcher: TermMatcher;
  /** The first glossary entry of a matched term (`TermMatch.key`): this book's own when it has one, else the first imported book's. */
  entryOf(key: string): GlossaryEntry | undefined;
  /** Every glossary entry of a matched term: this book's in book order, then each imported book's (more than one page means it is defined in several places). */
  entriesOf(key: string): GlossaryEntry[];
  /** The term keys the page at `path` defines itself (cached per page; a new BookTerms is built when the index changes). Those get no icon on that page. */
  definedOn(path: string): ReadonlySet<string>;
}

interface Built {
  stamp: string;
  loading: boolean;
  terms: BookTerms | null;
  /** The loaded book it was built for: a reload (option or manifest change) makes a new object. */
  loadedRef: object;
}

export class TermSource {
  private model: GlossaryModel;
  private built = new Map<string, Built>();
  /** Bumped when pages are created, deleted or renamed. */
  private pages = 0;

  constructor(private app: App) {
    this.model = new GlossaryModel(app);
  }

  /** Call `cb` when scanning changed some terms or the definition patterns changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    return this.model.subscribe(cb);
  }

  /** Follow a vault event so the glossary index stays current even when no Glossary view is open. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.model.fileEvent(kind, f, oldPath);
    if (kind !== "modify") this.pages++;
  }

  /** The terms of the book owning the page at `path`; null when marks are off (unless `ignoreSetting`), the page is in no book or the book has no terms. */
  forPath(path: string, ignoreSetting = false): BookTerms | null {
    if (!ignoreSetting && !termMarksFor(this.app).enabled) return null;
    if (isBookFile(path.split("/").pop() ?? "")) return null; // the manifest and the concepts file are not pages: nothing is marked in them
    const root = owningRoot(findManifests(this.app).map(rootOf), path);
    const loaded = root === null ? undefined : loadedBooksNow(this.app).find((b) => b.root === root);
    if (root === null || !loaded) return null;
    const books = loadedBooksNow(this.app);
    const imported = importedBooks(loaded, books).map((b) => `${b.root}|${bookLabel(this.app, b)}|${b.book.options.glossary}`).join("\u0001");
    const stamp = `${indexFor(this.app).version}|${settingsFor(this.app).compiled().key}|${this.pages}|${imported}`;
    const have = this.built.get(root);
    if (have && have.stamp === stamp && !have.loading && have.loadedRef === loaded) return have.terms;
    return this.build(root, loaded, stamp);
  }

  private build(root: string, loaded: Parameters<GlossaryModel["data"]>[0], stamp: string): BookTerms | null {
    const books = loadedBooksNow(this.app);
    const own = this.model.data(loaded, books);
    const imported = this.model.imported(loaded, books);
    const entries = mergeEntries(own.entries, imported.lists); // the book read comes first: its term wins the underline, tooltip and icon
    const loading = own.loading || imported.loading;
    const all = new Map<string, GlossaryEntry[]>();
    for (const e of entries) all.set(e.term.toLowerCase(), [...(all.get(e.term.toLowerCase()) ?? []), e]);
    const matcher = buildMatcher(entries.map((e) => e.term));
    const byPage = new Map<string, Set<string>>(); // from the entries already in hand, filled per page on demand
    const definedOn = (path: string): ReadonlySet<string> => {
      let s = byPage.get(path);
      if (!s) {
        s = new Set();
        for (const [k, es] of all) if (es.some((e) => e.path === path)) s.add(k);
        byPage.set(path, s);
      }
      return s;
    };
    const terms = matcher ? { root, matcher, entryOf: (k: string) => all.get(k)?.[0], entriesOf: (k: string) => all.get(k) ?? [], definedOn } : null;
    this.built.set(root, { stamp, loading, terms, loadedRef: loaded });
    return terms;
  }
}

const shared = new WeakMap<object, TermSource>();

/** One term source per app, shared by the marks and the Page glossary panel. */
export function termSourceFor(app: App): TermSource {
  let s = shared.get(app);
  if (!s) shared.set(app, (s = new TermSource(app)));
  return s;
}
