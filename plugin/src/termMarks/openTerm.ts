// What a click on a term's icon does: open the page that defines the term, at the definition.

import type { App } from "obsidian";
import { openFromGeneratedView, openGlossary, openGlossaryEntry } from "../glossary";
import type { BookTerms } from "./termSource";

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
