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
  /** Title of the imported book the line comes from; unset for the page's own book. */
  from?: string;
  /** Root folder of that book. */
  fromRoot?: string;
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

const own = (entries: GlossaryEntry[]) => entries.filter((e) => !e.fromBook);

/** The lines of a key as items: the page's own book's first, then one per imported book (tagged), in import order. */
function itemsOf(key: string, path: string, entries: GlossaryEntry[], here: boolean, withOwn: boolean): PageItem[] {
  const out: PageItem[] = [];
  const mine = withOwn ? itemFor(key, path, own(entries), here) : null;
  if (mine) out.push(mine);
  const roots = new Map<string, GlossaryEntry[]>();
  for (const e of entries) if (e.fromBook) roots.set(e.fromBook.root, [...(roots.get(e.fromBook.root) ?? []), e]);
  for (const [root, es] of roots) {
    const item = itemFor(key, path, es, false);
    if (item) out.push({ ...item, from: es[0].fromBook!.title, fromRoot: root });
  }
  return out;
}

function sorted(keys: Iterable<string>, path: string, entriesOf: (k: string) => GlossaryEntry[], here: boolean, defined: Set<string>): PageItem[] {
  const items: PageItem[] = [];
  // A page's own definition of a term is its only line under "Defined here"; an imported book's line of that term is just a mention.
  for (const k of new Set(keys)) items.push(...itemsOf(k, path, entriesOf(k), here, here || !defined.has(k)).filter((i) => !here || !i.from));
  return items.sort((a, b) => collator.compare(a.term, b.term));
}

/** "Defined here": the keys the page defines. "Mentioned here": the other keys found in its text, plus the imported books' lines of every mentioned term. Each sorted by term. */
export function groupPageTerms(
  path: string,
  definedKeys: Iterable<string>,
  mentioned: Iterable<string>,
  entriesOf: (key: string) => GlossaryEntry[],
): PageGroups {
  const defined = new Set(definedKeys);
  const found = new Set(mentioned);
  return { defined: sorted(defined, path, entriesOf, true, defined), mentioned: sorted(found, path, entriesOf, false, defined) };
}
