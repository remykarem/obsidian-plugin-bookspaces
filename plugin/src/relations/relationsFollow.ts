// Following the term (SPEC 6n): which term of the book the cursor, a click on a term mark or a command points at. The
// pure part is `termAtColumn` in core; this file reads the editor and the page around it.

import type { App, Editor } from "obsidian";
import { resolveName, resolverOf, termAtColumn, type TermKey } from "../core/relations";
import type { TermList } from "../core/relatedTerms";
import { findManifests, owningRoot, rootOf } from "../vault/vaultIndex";

/** The class the term marks put on a term of a page (termMarks/termIcon.ts `TERM_CLASS`; a test keeps the two equal). */
export const TERM_MARK_CLASS = "bookspaces-term";

/** The Bookspace that owns the page at `path`, or null. */
export function rootOfPath(app: App, path: string | undefined): string | null {
  return path ? owningRoot(findManifests(app).map(rootOf), path) : null;
}

/** The term under the head of an Obsidian editor's selection, or null (a selection that is itself a term counts, its head being at its edge). */
export function termAtEditor(editor: Pick<Editor, "getCursor" | "getLine">, list: TermList | null): TermKey | null {
  const head = editor.getCursor("head");
  return list ? termAtColumn(editor.getLine(head.line), head.ch, list.matcher, list.mainOf) : null;
}

/** The term under column `ch` of `line`, or null. */
export const termAtLine = (line: string, ch: number, list: TermList | null): TermKey | null => (list ? termAtColumn(line, ch, list.matcher, list.mainOf) : null);

/** The term a clicked element means: the text of a term mark, resolved like a relation's name. */
export function termOfMark(target: EventTarget | null, list: TermList | null): TermKey | null {
  const el = target instanceof Element ? target.closest(`.${TERM_MARK_CLASS}`) : null;
  const text = el?.textContent?.trim();
  return list && text ? resolveName(text, resolverOf(list)) : null;
}
