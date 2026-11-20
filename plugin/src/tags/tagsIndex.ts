// The Tags per-page cache: a page's tags are read from Obsidian's metadata cache once, until it changes.

import { getAllTags, type App, type TFile } from "obsidian";
import { uniqueTags } from "../core/tags";
import type { TagPlace } from "../core/tagsDeep";
import { readPlaces } from "./tagsPlaces";

export class TagsIndex {
  private cache = new Map<string, string[]>();
  /** Deep places per page, read only for books in deep display. */
  private places = new Map<string, TagPlace[]>();
  /** Bumped by every invalidation, so a read that was overtaken by an edit is not remembered. */
  private epoch = 0;
  /** Pages whose tags were read from the metadata cache, for tests and measurements. */
  reads = 0;

  constructor(private app: App) {}

  /**
   * The page's tags (inline `#tags` and frontmatter `tags`, code blocks excluded, normalised to a
   * leading `#`). Null while Obsidian has not indexed the page yet; that is not remembered.
   */
  tagsOf(f: TFile): string[] | null {
    const known = this.cache.get(f.path);
    if (known) return known;
    const cache = this.app.metadataCache.getFileCache(f);
    if (!cache) return null;
    this.reads++;
    const tags = uniqueTags(getAllTags(cache) ?? []);
    this.cache.set(f.path, tags);
    return tags;
  }

  /** The page's tag places (deep display); read once until the page changes. Null while not indexed. */
  async placesOf(f: TFile): Promise<TagPlace[] | null> {
    const known = this.places.get(f.path);
    if (known) return known;
    const epoch = this.epoch;
    const found = await readPlaces(this.app, f);
    if (found && epoch === this.epoch) this.places.set(f.path, found);
    return found;
  }

  /** The page changed (metadata `changed`, or modified): read it again next time. */
  invalidate(path: string): void {
    this.cache.delete(path);
    this.places.delete(path);
    this.epoch++;
  }
  moved(from: string, to: string): void {
    const c = this.cache.get(from);
    this.cache.delete(from);
    if (c) this.cache.set(to, c);
    this.places.delete(from);
    this.places.delete(to);
    this.epoch++;
  }
  clear(): void {
    this.cache.clear();
    this.places.clear();
    this.epoch++;
  }
}

const shared = new WeakMap<object, TagsIndex>();

/** One tag cache per app, shared by the panel row and the Tags page. */
export function tagsIndexFor(app: App): TagsIndex {
  let i = shared.get(app);
  if (!i) shared.set(app, (i = new TagsIndex(app)));
  return i;
}
