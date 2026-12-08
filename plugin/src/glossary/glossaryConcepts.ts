// The book's BOOKSPACE_CONCEPTS.md as a source of Glossary lines: read once (and again when it changes), parsed by core/concepts.

import { TFile, type App } from "obsidian";
import { CONCEPTS_NAME } from "../core/manifestName";
import { parseConcepts, type Concept } from "../core/concepts";
import type { GlossaryIndex } from "./glossaryIndex";

interface Cached {
  /** mtime and size when read. */
  key: string;
  concepts: Concept[];
}

const keyOf = (f: TFile) => `${f.stat?.mtime ?? 0}:${f.stat?.size ?? 0}`;
const signature = (cs: Concept[]) => cs.map((c) => `${c.term}\u0001${c.definition}\u0001${c.line}\u0001${c.head ?? ""}`).join("\u0002");

/** The path of a book's concepts file. */
export const conceptsPath = (root: string): string => (root ? `${root}/${CONCEPTS_NAME}` : CONCEPTS_NAME);

export class ConceptsFeed {
  private cache = new Map<string, Cached>();
  private reading = new Set<string>();

  constructor(private app: App, private index: GlossaryIndex) {}

  /** A read is in flight. */
  get pending(): boolean {
    return this.reading.size > 0;
  }

  /** The book's concepts as last read (empty when there is no file); a missing or stale read is started and the glossary index notifies when it lands. */
  of(root: string): Concept[] {
    const path = conceptsPath(root);
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) {
      if (this.cache.delete(path)) this.index.touch();
      return [];
    }
    const have = this.cache.get(path);
    if (!have || have.key !== keyOf(f)) void this.read(f);
    return have?.concepts ?? [];
  }

  /** A vault event: re-read the file when it changed, forget it when it went. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: { path: string; name: string }, oldPath?: string): void {
    if (kind === "rename" && oldPath?.endsWith(CONCEPTS_NAME) && this.cache.delete(oldPath)) this.index.touch();
    if (f.name !== CONCEPTS_NAME) return;
    if (kind === "delete") {
      if (this.cache.delete(f.path)) this.index.touch();
    } else {
      const file = this.app.vault.getAbstractFileByPath(f.path);
      if (file instanceof TFile && (kind !== "modify" || this.cache.has(f.path))) void this.read(file);
    }
  }

  private async read(f: TFile): Promise<void> {
    if (this.reading.has(f.path)) return;
    this.reading.add(f.path);
    try {
      let concepts: Concept[] = [];
      const key = keyOf(f);
      try {
        concepts = parseConcepts(await this.app.vault.cachedRead(f));
      } catch {
        concepts = [];
      }
      const was = this.cache.get(f.path);
      this.cache.set(f.path, { key, concepts });
      if (!was || signature(was.concepts) !== signature(concepts)) this.index.touch();
    } finally {
      this.reading.delete(f.path);
    }
  }
}
