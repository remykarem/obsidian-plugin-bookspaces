// The Tags page's data: which pages the book lists (with their place in it) and the pages grouped by tag. Pure.

import type { Book, Entry } from "./parser";
import type { DisplayTitle, Resolver } from "./modelTypes";

/** A listed page and where it sits in the book: the part, then the entries above it. */
export interface PageCrumb {
  path: string;
  crumbs: string[];
}

/** One place of a page that holds a tag. */
export interface TagPlace {
  tag: string;
  /** The heading or callout title; null means the page's own title. */
  label: string | null;
  /** Identifies the place (a titled callout, a heading, or the page), so repeats collapse. */
  key: string;
  /** Where the first occurrence in this place is; null for a frontmatter-only tag. */
  offset: number | null;
  line: number | null;
}

export interface PageTags extends PageCrumb {
  title: string;
  tags: string[];
  /** Deep display only: where in the page each tag sits (one entry per tag and place). */
  places?: TagPlace[];
}

export interface TagPage {
  path: string;
  /** The row's title: the page title, or in deep display the heading or callout title. */
  title: string;
  crumbs: string[];
  /** Deep display only: the page's own title. */
  pageTitle?: string;
  /** Deep display only: the occurrence this row opens; null for a frontmatter-only tag. */
  at?: { offset: number; line: number } | null;
}

export interface TagGroup {
  /** With the leading `#`, in the case it was first seen. */
  tag: string;
  pages: TagPage[];
}

export const CRUMB_SEPARATOR = " › ";
export const crumbText = (crumbs: string[]): string => crumbs.join(CRUMB_SEPARATOR);

/** The grey line of a row: the crumbs in navigation order; in deep display, ended by the page title when the row title is not it (`Part › Parent › Page`). */
export function rowSubtitle(p: TagPage): string {
  const crumbs = crumbText(p.crumbs);
  if (p.pageTitle === undefined || p.pageTitle === p.title) return crumbs;
  return crumbs ? `${crumbs} › ${p.pageTitle}` : p.pageTitle;
}

/** `#tag` with its leading `#`; null for nothing, a bare `#` or text with spaces. */
export function normalizeTag(raw: string): string | null {
  const t = raw.trim().replace(/^#*/, "");
  return t && !/\s/.test(t) ? `#${t}` : null;
}

/** The normalised tags of a page, each once (case-insensitively, first casing kept). */
export function uniqueTags(raw: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const r of raw) {
    const t = normalizeTag(r);
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()];
}

/**
 * Every page the book links, in book order, once each (its first place), with its breadcrumb:
 * the part it is under, then its ancestor entries. Stubs, missing pages and external links are left out.
 */
export function bookPageCrumbs(book: Book, resolver: Resolver, displayTitle?: DisplayTitle): PageCrumb[] {
  const out: PageCrumb[] = [];
  const seen = new Set<string>();
  const visit = (e: Entry, trail: string[]) => {
    const hit = e.target && e.target.kind !== "external" ? resolver.resolve(e.target) : null;
    if (hit && !seen.has(hit.path)) {
      seen.add(hit.path);
      out.push({ path: hit.path, crumbs: trail });
    }
    const next = [...trail, displayTitle?.(e) ?? e.title];
    e.children.forEach((c) => visit(c, next));
  };
  let part: string[] = [];
  for (const n of book.nodes) {
    if (n.type === "part") part = [n.title];
    else if (n.type === "separator") part = []; // a part's scope ends at the first `---`
    else if (n.type === "entry") visit(n, part);
  }
  return out;
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function groupFor(groups: Map<string, TagGroup>, tag: string): TagGroup {
  const g = groups.get(tag.toLowerCase()) ?? { tag, pages: [] };
  groups.set(tag.toLowerCase(), g);
  return g;
}

function addPlaces(groups: Map<string, TagGroup>, p: PageTags & { places: TagPlace[] }): void {
  for (const pl of p.places) {
    const at = pl.offset === null ? null : { offset: pl.offset, line: pl.line ?? 0 };
    groupFor(groups, pl.tag).pages.push({ path: p.path, title: pl.label ?? p.title, crumbs: p.crumbs, pageTitle: p.title, at });
  }
}

/**
 * Group pages by tag. Tags are flat (`#a/b` is its own group) and merge case-insensitively under
 * the casing seen first in book order; groups sort alphabetically, pages keep the order given.
 * A page with `places` (deep display) gets one row per place instead of one per page.
 */
export function buildTagGroups(pages: PageTags[]): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  for (const p of pages) {
    if (p.places) addPlaces(groups, { ...p, places: p.places });
    else for (const tag of uniqueTags(p.tags)) groupFor(groups, tag).pages.push({ path: p.path, title: p.title, crumbs: p.crumbs });
  }
  return [...groups.values()].sort((a, b) => collator.compare(a.tag, b.tag) || (a.tag < b.tag ? -1 : 1));
}
