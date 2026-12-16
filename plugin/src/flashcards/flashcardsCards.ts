// Flashcards from a book's Glossary: one card per Glossary line. Pure.

import { isAlias, type GlossaryEntry } from "../glossary";
import type { Card } from "./deck";

/** Front: the term. Back: the sentence with the term in bold (nothing for a term alone on its page), from the page title; the term's aliases (never cards of their own) above it. */
export function cardFromGlossary(e: GlossaryEntry): Card<GlossaryEntry> {
  return { front: e.term, back: e.lone ? "" : e.sentence, backBold: e.lone ? undefined : e.hl, ...(e.aliases?.length ? { also: e.aliases } : {}), pageTitle: e.title, from: e.title, source: e };
}

/** The cards of a book's Glossary lines: one per term, none for an alias. */
export const cardsFromGlossary = (entries: GlossaryEntry[]): Card<GlossaryEntry>[] => entries.filter((e) => !isAlias(e)).map(cardFromGlossary);

/** Identifies a card across rescans (offsets change as a page is edited; the page and the term do not). */
export const glossaryCardKey = (e: Pick<GlossaryEntry, "path" | "term">): string => `${e.path}|${e.term.toLowerCase()}`;
