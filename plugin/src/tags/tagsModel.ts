// The Tags page's data for one book: its linked pages, their tags (cached), the groups.

import { TFile, type App, type TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import { buildTagGroups, bookPageCrumbs, type PageTags, type TagGroup } from "../core/tags";
import { MANIFEST_NAME, makeDisplayTitle, makeResolver, pageTitle } from "../vault/vaultIndex";
import { tagsIndexFor } from "./tagsIndex";

export class TagsModel {
  private index = tagsIndexFor(this.app);

  constructor(private app: App) {}

  /** Follow a vault event. Redrawing is up to the caller. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void {
    if (kind === "rename" && oldPath) this.index.moved(oldPath, f.path);
    else if (kind === "delete" || kind === "modify") this.index.invalidate(f.path);
  }

  /** A page's metadata changed. */
  invalidate(path: string): void {
    this.index.invalidate(path);
  }

  /** Obsidian re-indexed everything: forget all cached tags. */
  reset(): void {
    this.index.clear();
  }

  /** The book's linked pages that have tags, in book order. Empty when the option is off. */
  pages(loaded: LoadedBook): PageTags[] {
    if (!loaded.book.options.tags) return [];
    const { manifest, book } = loaded;
    const crumbs = bookPageCrumbs(book, makeResolver(this.app, manifest), makeDisplayTitle(this.app, manifest));
    const out: PageTags[] = [];
    for (const c of crumbs) {
      const f = this.app.vault.getAbstractFileByPath(c.path);
      if (!(f instanceof TFile) || f.extension !== "md" || f.name === MANIFEST_NAME) continue;
      const tags = this.index.tagsOf(f);
      if (tags?.length) out.push({ ...c, title: pageTitle(this.app, f), tags });
    }
    return out;
  }

  /** Page display's groups, synchronously (the panel row needs only whether there are any tags). */
  groups(loaded: LoadedBook): TagGroup[] {
    return buildTagGroups(this.pages(loaded));
  }

  /** The groups as the book's `bookspaceTagsDisplay` wants them; deep display reads each page's places. */
  async groupsFor(loaded: LoadedBook): Promise<TagGroup[]> {
    if (loaded.book.options.tagsDisplay !== "deep") return this.groups(loaded);
    const pages = await Promise.all(this.pages(loaded).map((p) => this.withPlaces(p)));
    return buildTagGroups(pages);
  }

  private async withPlaces(p: PageTags): Promise<PageTags> {
    const f = this.app.vault.getAbstractFileByPath(p.path);
    const places = f instanceof TFile ? await this.index.placesOf(f) : null;
    return places ? { ...p, places } : p;
  }
}
