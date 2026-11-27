// Where glossary terms must not be marked in an editor: which syntax-tree nodes to skip, the
// frontmatter, and dropping matches that touch a skipped range. Pure.

import type { TermMatch } from "./termMatcher";

export interface Range {
  from: number;
  to: number;
}

/**
 * Syntax node names (lezer markdown and Obsidian's own, which are lower-case, hyphenated, joined
 * with `_`) that hold code, links, URLs, headings, math, comments, bold or a tag: no marks inside.
 */
const SKIP = /code|link|url|image|embed|head(?:er|ing)|math|frontmatter|comment|strong|html|tag|hmd-barelink|autolink/i;

export const isSkipNode = (name: string): boolean => SKIP.test(name);

/** Where the frontmatter block (`---` ... `---` at the very start) ends: the offset after its closing line; 0 if there is none. */
export function frontmatterEnd(text: string): number {
  const open = /^---[ \t]*\r?\n/.exec(text);
  if (!open) return 0;
  const close = /\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text.slice(open[0].length - 1));
  return close ? open[0].length - 1 + close.index + close[0].length : 0;
}

/** The ranges sorted and merged where they overlap or touch. */
export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a.from - b.from || a.to - b.to);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
    else out.push({ ...r });
  }
  return out;
}

/** The matches (sorted) that do not overlap any of `excluded`. */
export function dropExcluded(matches: TermMatch[], excluded: Range[]): TermMatch[] {
  const ex = mergeRanges(excluded);
  let k = 0;
  return matches.filter((m) => {
    while (k < ex.length && ex[k].to <= m.from) k++;
    return !(k < ex.length && ex[k].from < m.to);
  });
}
