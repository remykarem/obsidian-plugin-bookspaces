// Reading a page's deep tag places from Obsidian's metadata cache (plus a callout's first line for its title).

import { getAllTags, type App, type CachedMetadata, type TFile } from "obsidian";
import { calloutTitleOf, deepPlaces, type PageStructure, type SectionPos, type TagPlace } from "../core/tagsDeep";

/** The cache as a pure `PageStructure`: offsets of headings, sections and inline tags. */
export function structureOf(cache: CachedMetadata): PageStructure {
  return {
    headings: (cache.headings ?? []).map((h) => ({ heading: h.heading, level: h.level, offset: h.position.start.offset })),
    sections: (cache.sections ?? []).map((s) => ({ type: s.type, start: s.position.start.offset, end: s.position.end.offset })),
    tags: (cache.tags ?? []).map((t) => ({ tag: t.tag, offset: t.position.start.offset, line: t.position.start.line })),
    allTags: getAllTags(cache) ?? [],
  };
}

/** The callout title lookup over the page text: only the section's first line is looked at. */
const titleFrom = (text: string) => (s: SectionPos) => calloutTitleOf(text.slice(s.start, s.end).split("\n", 1)[0]);

/** A page's places; null while Obsidian has not indexed it. The text is read only when the page has a callout. */
export async function readPlaces(app: App, file: TFile): Promise<TagPlace[] | null> {
  const cache = app.metadataCache.getFileCache(file);
  if (!cache) return null;
  const s = structureOf(cache);
  const text = s.sections.some((x) => x.type === "callout") ? await app.vault.cachedRead(file) : "";
  return deepPlaces(s, titleFrom(text));
}
