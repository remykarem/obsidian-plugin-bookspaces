// Deep titles for the Tags page: which place of a page (heading or callout) each tag sits in. Pure:
// the page structure comes from Obsidian's metadata cache, mapped here by character offsets.

import { normalizeTag, uniqueTags, type TagPlace } from "./tags";

export interface HeadingPos {
  heading: string;
  level: number;
  offset: number;
}
export interface SectionPos {
  type: string;
  start: number;
  end: number;
}
export interface TagPos {
  tag: string;
  offset: number;
  line: number;
}
export interface PageStructure {
  headings: HeadingPos[];
  sections: SectionPos[];
  /** Inline tags with positions (code blocks already excluded by Obsidian). */
  tags: TagPos[];
  /** Every tag of the page, inline and frontmatter (as `getAllTags` reports them). */
  allTags: string[];
}

export type { TagPlace };

/** Lookup of a callout section's title (null when it has none). */
export type CalloutTitle = (section: SectionPos) => string | null;

/** Markdown in a title shown as plain text: links, wikilinks, emphasis, code and highlights. */
export function plainTitle(s: string): string {
  return s
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|[*_`])/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The title on a callout's first line (`> [!note]- Title`); null when there is none. */
export function calloutTitleOf(firstLine: string): string | null {
  const m = /^\s*>\s*\[![^\]\s]+\][+-]?[ \t]*(.*)$/.exec(firstLine);
  return m ? plainTitle(m[1]) || null : null;
}

/** The innermost section that contains the offset. */
function enclosing(sections: SectionPos[], offset: number): SectionPos | undefined {
  let best: SectionPos | undefined;
  for (const s of sections) {
    const inside = s.start <= offset && offset < s.end;
    if (inside && (!best || (s.start >= best.start && s.end <= best.end))) best = s;
  }
  return best;
}

function headingAbove(headings: HeadingPos[], offset: number): HeadingPos | undefined {
  let best: HeadingPos | undefined;
  for (const h of headings) if (h.offset <= offset && (!best || h.offset >= best.offset)) best = h;
  return best;
}

/** The place of an offset: a titled callout's title only, else the nearest heading above, else the page. */
export function placeAt(offset: number, s: PageStructure, calloutTitle: CalloutTitle): Pick<TagPlace, "label" | "key"> {
  const sec = enclosing(s.sections, offset);
  const title = sec?.type === "callout" ? calloutTitle(sec) : null;
  if (sec && title) return { label: title, key: `c:${sec.start}` };
  const h = headingAbove(s.headings, offset);
  return h ? { label: h.heading, key: `h:${h.offset}` } : { label: null, key: "p" };
}

/**
 * One place per tag and distinct section, in document order; frontmatter-only tags come first, on the
 * page itself. Two occurrences under the same heading or callout are one place.
 */
export function deepPlaces(s: PageStructure, calloutTitle: CalloutTitle): TagPlace[] {
  const seen = new Set<string>();
  const inline: TagPlace[] = [];
  for (const t of [...s.tags].sort((a, b) => a.offset - b.offset)) {
    const tag = normalizeTag(t.tag);
    if (!tag) continue;
    const p = placeAt(t.offset, s, calloutTitle);
    const id = `${tag.toLowerCase()}|${p.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    inline.push({ tag, ...p, offset: t.offset, line: t.line });
  }
  const have = new Set(inline.map((p) => p.tag.toLowerCase()));
  const only = uniqueTags(s.allTags).filter((t) => !have.has(t.toLowerCase()));
  return [...only.map((tag): TagPlace => ({ tag, label: null, key: "p", offset: null, line: null })), ...inline];
}
