// What a click on a term's icon does: open the page that defines the term, at the definition.

import type { App, TFile } from "obsidian";
import { openFromGeneratedView, openGlossary, openGlossaryEntry } from "../glossary";
import type { BookTerms } from "./termSource";

type OpenFile = (file: TFile, eState?: Record<string, unknown>) => Promise<void>;

/**
 * Open the definition of `key` for a reader of the page at `fromPath`. A term defined on exactly one
 * page opens that page at the bold definition; a term defined on several pages opens the Glossary at
 * the term so the reader can choose. A page never shows the icon for a term it defines itself, so
 * `fromPath` is not needed to tell that case apart.
 */
export function openTerm(app: App, terms: BookTerms, key: string, _fromPath: string): Promise<void> {
  const entries = terms.entriesOf(key);
  const first = entries[0];
  if (!first || new Set(entries.map((e) => e.path)).size > 1) return openGlossary(app, terms.root, first?.term ?? key);
  return openGlossaryEntry(app, first, (f, st) => openFromGeneratedView(app, f, st));
}

/**
 * Like `openTerm` for a reader of the page at `fromPath` who also sees the terms the page defines
 * itself (the Page glossary panel): such a term opens that definition on the page itself, through
 * `openHere`. The in-text icon never shows for those, so `openTerm` stays as it is.
 */
export function openTermOnPage(app: App, terms: BookTerms, key: string, fromPath: string, openHere: OpenFile): Promise<void> {
  const own = terms.entriesOf(key).find((e) => e.path === fromPath);
  return own ? openGlossaryEntry(app, own, openHere) : openTerm(app, terms, key, fromPath);
}
