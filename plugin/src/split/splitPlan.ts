// Plan for "Split by heading": which pages to create from a page's sections. Pure: no Obsidian imports.
// Rules are in SPEC.md ("Split by heading"). Reuses the heading reader of "Convert note into a Bookspace".

import { sanitiseFileName } from "../bookCreation/newPage";
import { parseNote, splitAt, type ParsedNote } from "../explode/explodeParse";

export interface LevelChoice {
  level: number;
  /** number of headings of that level */
  count: number;
}

export interface SplitFile {
  /** file name with `.md` */
  fileName: string;
  /** the heading as plain text (never empty) */
  title: string;
  /** the section without its heading line; "" for an empty section */
  content: string;
}

/** Heading levels that have at least two headings, shallowest first. */
export function levelChoices(note: ParsedNote): LevelChoice[] {
  const counts = new Map<number, number>();
  for (const h of note.headings) counts.set(h.level, (counts.get(h.level) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count >= 2)
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => a.level - b.level);
}

export const choiceLabel = (c: LevelChoice): string => `H${c.level} (${c.count} sections)`;

/** `Name.md`, or `Name 2.md`... : the first not in `taken` (lower-cased); the winner is added to it. */
function takeName(taken: Set<string>, title: string): string {
  const base = sanitiseFileName(title);
  for (let n = 1; ; n++) {
    const name = `${n === 1 ? base : `${base} ${n}`}.md`;
    if (!taken.has(name.toLowerCase())) {
      taken.add(name.toLowerCase());
      return name;
    }
  }
}

/**
 * One file per heading of exactly `level`, in document order. A heading of a lower number ends the
 * previous section and is itself not turned into a page. `existing` are the file names (with
 * `.md`) already in the target folder; they are never reused.
 */
export function planSplit(note: ParsedNote, level: number, existing: Iterable<string>): SplitFile[] {
  const taken = new Set([...existing].map((n) => n.toLowerCase()));
  return splitAt(note, level)
    .sections.filter((s) => s.heading.level === level)
    .map((s) => {
      const title = s.heading.title || "Untitled";
      const text = s.content.join("\n");
      return { fileName: takeName(taken, title), title, content: text ? text + "\n" : "" };
    });
}
