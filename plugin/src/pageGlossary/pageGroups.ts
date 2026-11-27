// The two groups of the Page glossary: terms this page defines, and other terms it mentions. Pure.

import { entryText, type GlossaryEntry } from "../glossary";

export interface PageItem {
  /** The term's key (lower-cased), as the matcher gives it. */
  key: string;
  term: string;
  /** The definition as the Glossary page shows it. */
  text: string;
  /** How many other pages also define the term. */
  more: number;
  /** The entry shown: this page's own for a term defined here, else the first of the book. */
  entry: GlossaryEntry;
  here: boolean;
}

export interface PageGroups {
  defined: PageItem[];
  mentioned: PageItem[];
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function itemFor(key: string, path: string, entries: GlossaryEntry[], here: boolean): PageItem | null {
  const entry = (here ? entries.find((e) => e.path === path) : undefined) ?? entries[0];
  if (!entry) return null;
  const others = new Set(entries.map((e) => e.path));
  others.delete(entry.path);
  return { key, term: entry.term, text: entryText(entry), more: others.size, entry, here };
}

function sorted(keys: Iterable<string>, path: string, entriesOf: (k: string) => GlossaryEntry[], here: boolean): PageItem[] {
  const items: PageItem[] = [];
  for (const k of new Set(keys)) {
    const item = itemFor(k, path, entriesOf(k), here);
    if (item) items.push(item);
  }
  return items.sort((a, b) => collator.compare(a.term, b.term));
}

/** "Defined here": the keys the page defines. "Mentioned here": the other keys found in its text. Each sorted by term. */
export function groupPageTerms(
  path: string,
  definedKeys: Iterable<string>,
  mentioned: Iterable<string>,
  entriesOf: (key: string) => GlossaryEntry[],
): PageGroups {
  const defined = new Set(definedKeys);
  const rest = [...mentioned].filter((k) => !defined.has(k));
  return { defined: sorted(defined, path, entriesOf, true), mentioned: sorted(rest, path, entriesOf, false) };
}
