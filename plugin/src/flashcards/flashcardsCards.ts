// Flashcards from a book's Glossary: one card per Glossary line. Pure.

import type { GlossaryEntry } from "../glossary";
import type { Card } from "./deck";

/** Front: the term. Back: the sentence with the term in bold (nothing for a term alone on its page), from the page title. */
export function cardFromGlossary(e: GlossaryEntry): Card<GlossaryEntry> {
  return { front: e.term, back: e.lone ? "" : e.sentence, backBold: e.lone ? undefined : e.hl, from: e.title, source: e };
}

/** Identifies a card across rescans (offsets change as a page is edited; the page and the term do not). */
export const glossaryCardKey = (e: Pick<GlossaryEntry, "path" | "term">): string => `${e.path}|${e.term.toLowerCase()}`;
