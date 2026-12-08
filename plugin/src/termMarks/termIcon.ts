// The pieces both surfaces (editor and reading view) share: classes, tooltip text and the "?" icon.

import { getIconIds, setIcon } from "obsidian";
import { aliasTip } from "../core/aliasText";
import { entryText, isAlias } from "../glossary";
import type { BookTerms } from "./termSource";

export const TERM_CLASS = "bookspaces-term";
export const ICON_CLASS = "bookspaces-term-icon";

/** What a click on an icon does: open the term's definition (`key` of `terms`) from the page at `path`. */
export type OpenTerm = (terms: BookTerms, key: string, path: string) => void;

/** lucide renamed `help-circle` to `circle-help`; use whichever this Obsidian has. */
export function iconName(): string {
  try {
    return getIconIds().includes("lucide-circle-help") ? "circle-help" : "help-circle";
  } catch {
    return "help-circle";
  }
}

/** The tooltip of a matched term: the first entry's text as the Glossary page shows it (`<alias> — see <main>` for an alias), and the book it comes from when imported. */
export function tooltipFor(terms: BookTerms, key: string): string {
  const e = terms.entryOf(key);
  if (!e) return "";
  const text = isAlias(e) ? aliasTip(e.term, e.aliasOf!) : entryText(e); // an alias never shows a definition of its own
  return e.fromBook ? `${text} (from ${e.fromBook.title})` : text;
}

/** The "?" icon element (a widget in the editor, a span in reading view). It holds no text. */
export function makeIcon(doc: Document, terms: BookTerms, key: string, onClick: () => void): HTMLElement {
  const e = terms.entryOf(key);
  const el = doc.createElement("span");
  el.className = ICON_CLASS;
  el.setAttribute("role", "button");
  el.setAttribute("aria-label", `Open "${e?.term ?? key}" in the Glossary`);
  el.setAttribute("title", tooltipFor(terms, key));
  setIcon(el, iconName());
  const go = (ev: Event) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick();
  };
  el.addEventListener("mousedown", (ev) => ev.preventDefault()); // keep the editor's cursor and selection
  el.addEventListener("click", go);
  return el;
}
