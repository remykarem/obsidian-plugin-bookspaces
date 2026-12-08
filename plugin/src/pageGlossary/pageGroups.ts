// The two groups of the Page glossary: terms this page defines, and other terms it mentions. Pure.

import { seeText } from "../core/aliasText";
import { entryText, isAlias, type GlossaryEntry } from "../glossary";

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
  /** Set when the row says `see <form>` (in `text`) instead of a definition: an alias of a term, or a form whose lead form is on the page. */
  see?: string;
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
  return { key, term: entry.term, text: entryText(entry), more: others.size, entry, here, ...(isAlias(entry) ? { see: entry.aliasOf } : {}) };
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

/** The items of `keys` in the order given. */
function itemsFor(keys: Iterable<string>, path: string, entriesOf: (k: string) => GlossaryEntry[], here: boolean, defined: Set<string>): PageItem[] {
  const items: PageItem[] = [];
  // A page's own definition of a term is its only line under "Defined here"; an imported book's line of that term is just a mention.
  for (const k of new Set(keys)) items.push(...itemsOf(k, path, entriesOf(k), here, here || !defined.has(k)).filter((i) => !here || !i.from));
  return items;
}

const bySpelling = (items: PageItem[]) => items.sort((a, b) => collator.compare(a.term, b.term));

/** The forms of one term (its main term and aliases) that a page mentions, per book. */
const familyOf = (i: PageItem): string => `${i.fromRoot ?? ""}|${(isAlias(i.entry) ? i.entry.aliasOf! : i.entry.term).toLowerCase()}`;

/** The row of the main term for an alias that leads its family (the main term is not on the page): its definition under the alias's own spelling. */
function leadRow(alias: PageItem, path: string, entriesOf: (k: string) => GlossaryEntry[]): PageItem {
  const book = (e: GlossaryEntry) => (e.fromBook?.root ?? "") === (alias.fromRoot ?? "");
  const mains = entriesOf(alias.entry.aliasOf!.toLowerCase()).filter((e) => !isAlias(e) && book(e));
  mains.sort((a, b) => Number(b.path === alias.entry.path) - Number(a.path === alias.entry.path));
  const item = itemFor(alias.key, path, mains, false);
  if (!item) return alias;
  return { ...item, key: alias.key, term: alias.term, from: alias.from, fromRoot: alias.fromRoot };
}

/**
 * The mentioned forms of a term, as rows: the lead form (the main term when it is on the page, else the alias that comes
 * first in the text) carries the definition; every other form says `see <lead>`, a form that is on the page. `items` come
 * in the order the forms first appear in the text.
 */
function leadForms(items: PageItem[], path: string, entriesOf: (k: string) => GlossaryEntry[]): PageItem[] {
  const families = new Map<string, PageItem[]>();
  for (const i of items) families.set(familyOf(i), [...(families.get(familyOf(i)) ?? []), i]);
  const out: PageItem[] = [];
  for (const forms of families.values()) {
    const lead = forms.find((f) => !isAlias(f.entry)) ?? forms[0];
    for (const f of forms) {
      if (f !== lead) out.push({ ...f, see: lead.term, text: seeText(lead.term) });
      else out.push(isAlias(f.entry) ? leadRow(f, path, entriesOf) : f);
    }
  }
  return out;
}

/** "Defined here": the keys the page defines (each alias a `see <main>` row). "Mentioned here": the other keys found in its text, plus the imported books' lines of every mentioned term; of the forms of one term, the lead form shows the definition. Each sorted by term. */
export function groupPageTerms(
  path: string,
  definedKeys: Iterable<string>,
  mentioned: Iterable<string>,
  entriesOf: (key: string) => GlossaryEntry[],
): PageGroups {
  const defined = new Set(definedKeys);
  const found = new Set(mentioned);
  return {
    defined: bySpelling(itemsFor(defined, path, entriesOf, true, defined)),
    mentioned: bySpelling(leadForms(itemsFor(found, path, entriesOf, false, defined), path, entriesOf)),
  };
}
