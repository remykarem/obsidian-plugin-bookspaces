// How a glossary sentence is drawn: the sentence with its term in bold. Shared by the Glossary page, the Page glossary and Flashcards.

/** Append `sentence` to `parent` as text with the part `hl` (start, end) in bold; nothing is bold when `hl` is empty. */
export function drawSentence(parent: HTMLElement, sentence: string, hl: readonly [number, number]): void {
  parent.appendChild(document.createTextNode(sentence.slice(0, hl[0])));
  if (hl[1] > hl[0]) parent.createEl("strong", { text: sentence.slice(hl[0], hl[1]) });
  parent.appendChild(document.createTextNode(sentence.slice(hl[1])));
}
