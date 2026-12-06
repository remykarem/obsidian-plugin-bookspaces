// The Concepts page's data for one book: the concepts file's lines in file order, each with the page that defines it, if any.

import { TFile, type App, type TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { parseConcepts, type Concept } from "../core/concepts";
import { CONCEPTS_NAME } from "../core/manifestName";
import { GlossaryModel, type GlossaryEntry } from "../glossary";
import { conceptsFile } from "./conceptsIo";

export interface ConceptRow {
  concept: Concept;
  /** The Glossary entry of a page that defines the term in bold (case-insensitive); null when no page does. */
  coveredBy: GlossaryEntry | null;
}

export class ConceptsModel {
  private glossary = new GlossaryModel(this.app);

  constructor(private app: App) {}

  /** Call `cb` when the Glossary's terms changed (a page was scanned), which can change what is covered. */
  subscribe(cb: () => void): () => void {
    return this.glossary.subscribe(cb);
  }

  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    this.glossary.fileEvent(kind, f, oldPath);
  }

  /** The book's concepts in file order, without the pages that cover them. Empty when the option is off. */
  async list(loaded: LoadedBook): Promise<Concept[]> {
    if (!loaded.book.options.concepts) return [];
    const f = conceptsFile(this.app, loaded.root);
    return f instanceof TFile && f.name === CONCEPTS_NAME ? parseConcepts(await this.app.vault.cachedRead(f).catch(() => "")) : [];
  }

  /** The book's concepts, each with the page that defines its term. */
  async rows(loaded: LoadedBook, books: LoadedBook[]): Promise<ConceptRow[]> {
    const concepts = await this.list(loaded);
    if (!concepts.length) return [];
    const defined = new Map<string, GlossaryEntry>();
    // Coverage is the Glossary's own extraction of bold terms in the pages, read whether or not the book's Glossary option is on.
    for (const e of this.glossary.pageEntries(loaded, books)) if (!defined.has(e.term.toLowerCase())) defined.set(e.term.toLowerCase(), e);
    return concepts.map((concept) => ({ concept, coveredBy: defined.get(concept.term.toLowerCase()) ?? null }));
  }
}
