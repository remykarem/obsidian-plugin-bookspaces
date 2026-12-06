// The Glossary's data for one book: its pages, their terms (scanned lazily), the sorted entries.

import { TFile, type App, type TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { ConceptsFeed, conceptsPath } from "./glossaryConcepts";
import { buildGlossary, filterGlossary, type GlossaryEntry } from "./glossary";
import { indexFor } from "./glossaryIndex";
import { settingsFor } from "./glossarySettings";
import { referencedPaths } from "../core/model";
import { isBookFile, bookPages, makeResolver, pageTitle } from "../vault/vaultIndex";

export interface GlossaryData {
  /** The entries, already filtered. */
  entries: GlossaryEntry[];
  /** Some page has not been scanned yet. */
  loading: boolean;
}

const isSummary = (f: TFile) => f.name.toLowerCase() === "summary.md";

/** The book's pages in book order: listed pages first (as the list shows them), then the rest by path. */
export function glossaryFiles(app: App, loaded: LoadedBook, roots: string[]): TFile[] {
  const { manifest, root, book } = loaded;
  const inBook = bookPages(app, root, roots, book.options.exclude);
  const byPath = new Map(inBook.map((f) => [f.path, f]));
  const listed: TFile[] = [];
  for (const p of referencedPaths(book, makeResolver(app, manifest))) {
    const f = byPath.get(p) ?? app.vault.getAbstractFileByPath(p);
    if (f instanceof TFile && f.extension === "md" && !listed.includes(f)) listed.push(f);
  }
  const seen = new Set(listed.map((f) => f.path));
  const rest = inBook.filter((f) => !seen.has(f.path)).sort((a, b) => a.path.localeCompare(b.path));
  return [...listed, ...rest].filter((f) => !isBookFile(f.name) && !isSummary(f));
}

export class GlossaryModel {
  private memo: { sig: string; entries: GlossaryEntry[] } | null = null;
  private pageMemo: { sig: string; entries: GlossaryEntry[] } | null = null;
  private index = indexFor(this.app);
  private concepts = new ConceptsFeed(this.app, this.index);

  constructor(private app: App) {}

  /** Call `cb` when scanning changed some terms or the definition patterns changed. */
  subscribe(cb: () => void): () => void {
    const offs = [this.index.subscribe(cb), settingsFor(this.app).subscribe(cb)];
    return () => offs.forEach((off) => off());
  }

  /** Follow a vault event. Redrawing is up to the caller. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.concepts.fileEvent(kind, f, oldPath);
    if (kind === "rename" && oldPath) this.index.moved(oldPath, f.path);
    else if (kind === "delete") this.index.removed(f.path);
    else if (kind === "modify" && f instanceof TFile && f.extension === "md") this.index.modified(f);
  }

  /**
   * The entries the book's pages define in bold (no concepts), whether or not the Glossary option is on: only a lookup for
   * "which page defines this term", never a listing. Uses the same scan and extraction as `data`.
   */
  pageEntries(loaded: LoadedBook, books: LoadedBook[]): GlossaryEntry[] {
    const files = glossaryFiles(this.app, loaded, books.map((b) => b.root));
    const { terms } = this.index.collect(files);
    const pages = files.map((f) => ({ path: f.path, title: pageTitle(this.app, f), terms: terms.get(f.path) ?? [] }));
    const sig = `${this.index.version}\n${settingsFor(this.app).compiled().key}\n` + pages.map((p) => `${p.path}|${p.title}`).join("\n");
    if (this.pageMemo?.sig !== sig) this.pageMemo = { sig, entries: buildGlossary(pages) };
    return this.pageMemo.entries;
  }

  /** The entries of a book (starting or continuing the scan). Empty when the option is off. */
  data(loaded: LoadedBook, books: LoadedBook[], filter = ""): GlossaryData {
    if (!loaded.book.options.glossary) return { entries: [], loading: false };
    const files = glossaryFiles(this.app, loaded, books.map((b) => b.root));
    const { terms, loading } = this.index.collect(files);
    const concepts = this.concepts.of(loaded.root);
    const pages = files.map((f) => ({ path: f.path, title: pageTitle(this.app, f), terms: terms.get(f.path) ?? [] }));
    const sig = `${this.index.version}\n${settingsFor(this.app).compiled().key}\n` + pages.map((p) => `${p.path}|${p.title}`).join("\n");
    if (this.memo?.sig !== sig) this.memo = { sig, entries: buildGlossary(pages, { path: conceptsPath(loaded.root), title: "Concepts", concepts }) };
    return { entries: filterGlossary(this.memo.entries, filter), loading: loading || this.concepts.pending };
  }
}
