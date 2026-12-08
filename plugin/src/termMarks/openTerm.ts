// What a click on a term's icon does: open the page that defines the term, at the definition.

import type { App, TFile } from "obsidian";
import { bookOf, isAlias, openFromGeneratedView, openGlossary, openGlossaryEntry, type GlossaryEntry } from "../glossary";
import type { BookTerms } from "./termSource";

type OpenFile = (file: TFile, eState?: Record<string, unknown>) => Promise<void>;

/**
 * Open the definition of `key` for a reader of the page at `fromPath`. A term defined on exactly one
 * page opens that page at the bold definition; a term defined on several pages opens the Glossary at
 * the term so the reader can choose. A page never shows the icon for a term it defines itself, so
 * `fromPath` is not needed to tell that case apart. Imported terms: by default the first line decides, which is
 * the reader's own book's when it defines the term; `fromRoot` picks the lines of one book instead (an imported
 * line in the Page glossary). An alias opens its main term. An imported book is opened through its Glossary only when that is on, else at the first page.
 */
export function openTerm(app: App, terms: BookTerms, key: string, _fromPath: string, fromRoot?: string): Promise<void> {
  const [head] = terms.entriesOf(key);
  if (head && isAlias(head)) {
    // An alias opens its main term (the main term's definition, or the Glossary at it when several pages define it).
    const main = head.aliasOf!.toLowerCase();
    if (main !== key && terms.entriesOf(main).some((e) => !isAlias(e))) return openTerm(app, terms, main, _fromPath, fromRoot ?? bookOf(head, terms.root));
  }
  const all = terms.entriesOf(key);
  const root = fromRoot ?? (all[0] ? bookOf(all[0], terms.root) : terms.root);
  const entries: GlossaryEntry[] = all.filter((e) => bookOf(e, terms.root) === root);
  const first = entries[0];
  const glossaryOn = first?.fromBook ? first.fromBook.glossary : true;
  if (first && glossaryOn && new Set(entries.map((e) => e.path)).size > 1) return openGlossary(app, root, first.term);
  if (!first) return openGlossary(app, terms.root, key);
  return openGlossaryEntry(app, first, (f, st) => openFromGeneratedView(app, f, st));
}

/**
 * Like `openTerm` for a reader of the page at `fromPath` who also sees the terms the page defines
 * itself (the Page glossary panel): such a term opens that definition on the page itself, through
 * `openHere`. The in-text icon never shows for those, so `openTerm` stays as it is.
 */
export function openTermOnPage(app: App, terms: BookTerms, key: string, fromPath: string, openHere: OpenFile, fromRoot?: string): Promise<void> {
  const own = terms.entriesOf(key).find((e) => e.path === fromPath);
  return own ? openGlossaryEntry(app, own, openHere) : openTerm(app, terms, key, fromPath, fromRoot);
}
