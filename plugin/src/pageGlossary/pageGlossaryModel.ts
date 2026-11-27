// The Page glossary's data for one page: which state it is in and, for a page with terms, the two groups.

import type { App, TFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { owningRoot } from "../vault/vaultIndex";
import type { BookTerms, TermSource } from "../termMarks";
import { mentionedKeys } from "./pageMentions";
import { groupPageTerms, type PageGroups } from "./pageGroups";

export type PageState =
  | { kind: "no-page" }
  | { kind: "no-book" }
  | { kind: "off" }
  | { kind: "ready"; path: string; terms: BookTerms | null; groups: PageGroups };

const EMPTY: PageGroups = { defined: [], mentioned: [] };

interface Mentions {
  /** mtime and size of the page when read. */
  stamp: string;
  keys: Set<string>;
}

export class PageGlossaryModel {
  /** Per matcher (one per book term-set version, so a new one drops the old), per page: what the page mentions. */
  private mentions = new WeakMap<BookTerms, Map<string, Mentions>>();

  constructor(
    private app: App,
    private source: TermSource,
  ) {}

  async compute(file: TFile | null, books: LoadedBook[]): Promise<PageState> {
    if (!file) return { kind: "no-page" };
    const root = owningRoot(books.map((b) => b.root), file.path);
    const loaded = books.find((b) => b.root === root);
    if (root === null || !loaded) return { kind: "no-book" };
    if (!loaded.book.options.glossary) return { kind: "off" };
    const terms = this.source.forPath(file.path, true);
    if (!terms) return { kind: "ready", path: file.path, terms: null, groups: EMPTY };
    const keys = await this.keysOf(file, terms);
    return { kind: "ready", path: file.path, terms, groups: groupPageTerms(file.path, terms.definedOn(file.path), keys, terms.entriesOf) };
  }

  private async keysOf(file: TFile, terms: BookTerms): Promise<Set<string>> {
    let pages = this.mentions.get(terms);
    if (!pages) this.mentions.set(terms, (pages = new Map()));
    const stamp = `${file.stat?.mtime ?? 0}:${file.stat?.size ?? 0}`;
    const have = pages.get(file.path);
    if (have?.stamp === stamp) return have.keys;
    let keys = new Set<string>();
    try {
      keys = mentionedKeys(await this.app.vault.cachedRead(file), terms.matcher);
    } catch {
      // Unreadable page (deleted meanwhile): no mentions.
    }
    pages.set(file.path, { stamp, keys });
    return keys;
  }
}
