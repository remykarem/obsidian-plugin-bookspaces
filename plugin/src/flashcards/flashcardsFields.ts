// Drawing the fields every source shares (term, aliases, nearest heading, page title), and the also-line rule.

import { alsoText } from "../core/aliasText";
import { layoutHas, type FlashcardLayout } from "../core/flashcardFields";
import type { Card } from "./deck";
import { drawAlso } from "./flashcardsAlso";

/** The term (or a quote's comment): large, bold, centred. */
export const drawTerm = (el: HTMLElement, text: string): void => void el.createDiv({ cls: "bookspaces-fc-term", text });

/** Muted small text: the nearest heading, the page title. */
export const drawMuted = (el: HTMLElement, kind: "heading" | "pagetitle" | "tags", text: string): void =>
  void el.createDiv({ cls: `bookspaces-fc-meta bookspaces-fc-${kind}`, text });

/**
 * The automatic "also: a, b" line above the definition. It is there as long as no page has the "Also known as" field:
 * ticking that field replaces it. The default layout has no such field, so it stays as before.
 */
export const autoAlso = (card: Card, layout: FlashcardLayout): boolean => !!card.also?.length && !layoutHas(layout, "aliases");

/** The definition of a card as text: itself, else (a term still to be defined) the also-line it would carry. */
export const definitionText = (card: Card, layout: FlashcardLayout): string => card.back || (autoAlso(card, layout) ? alsoText(card.also!) : "");

/** The "Also known as" field. */
export const aliasesText = (card: Card): string => (card.also?.length ? alsoText(card.also) : "");

/** Draw the also-line above a definition when the rule says so. */
export const drawAutoAlso = (el: HTMLElement, card: Card, layout: FlashcardLayout): void => {
  if (autoAlso(card, layout)) drawAlso(el, card);
};
