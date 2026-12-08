// The line on a card's back that names the term's other forms (aliases), above the answer.

import { alsoText } from "../core/aliasText";
import type { Card } from "./deck";

/** Draw `also: a, b` into the back's text area when the card has aliases. */
export function drawAlso(el: HTMLElement, card: Card): void {
  if (card.also?.length) el.createDiv({ cls: "bookspaces-fc-also", text: alsoText(card.also) });
}
