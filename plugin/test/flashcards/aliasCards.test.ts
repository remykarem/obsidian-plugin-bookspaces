// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseConcepts } from "../../src/core/concepts";
import { alsoText } from "../../src/core/aliasText";
import { cardFromConcept } from "../../src/flashcards/conceptsSource";
import { cardFromGlossary, cardsFromGlossary, glossaryCardKey } from "../../src/flashcards/flashcardsCards";
import { drawAlso } from "../../src/flashcards/flashcardsAlso";
import { buildDeck } from "../../src/flashcards/deck";
import { bookEntries } from "../helpers/aliasBook";

describe("Flashcards and aliases (AC7)", () => {
  const es = bookEntries({
    "a.md": "**Router** / **Gateway** / **Hub** — Forwards packets.\n\n**Cache** — Fast.",
    "b.md": "**Router** — Again.",
  });
  const cards = cardsFromGlossary(es);

  it("aliases get no cards of their own", () => {
    expect(cards.map((c) => c.front).sort()).toEqual(["Cache", "Router", "Router"]);
    expect(es.length).toBe(5);
  });
  it("no card has an empty back for an alias, and none repeats", () => {
    expect(new Set(cards.map((c) => glossaryCardKey(c.source))).size).toBe(cards.length);
    expect(cards.every((c) => c.back)).toBe(true);
    expect(buildDeck(cards).length).toBe(cards.length);
  });
  it("the main term's card lists its aliases for the back", () => {
    const [a, b] = cards.filter((c) => c.front === "Router");
    expect(a.also).toEqual(["Gateway", "Hub"]);
    expect(b.also).toBeUndefined(); // the other definition has no aliases
    expect(cards.find((c) => c.front === "Cache")!.also).toBeUndefined();
  });
  it("a card's text does not change otherwise", () => {
    const c = cardFromGlossary(es.find((e) => e.term === "Cache")!);
    expect(c).toMatchObject({ front: "Cache", back: "Fast.", from: "a" });
  });
  it("the also line is drawn above the answer, in one fixed pattern", () => {
    const el = document.createElement("div");
    drawAlso(el, cards.find((c) => c.front === "Router")!);
    expect(el.textContent).toBe("also: Gateway, Hub");
    expect(el.textContent).toBe(alsoText(["Gateway", "Hub"]));
    const none = document.createElement("div");
    drawAlso(none, cards.find((c) => c.front === "Cache")!);
    expect(none.childElementCount).toBe(0);
  });
  it("concept cards carry their aliases too", () => {
    const [c] = parseConcepts('- **Cache** (aka "**Store**", "**Buffer**") — Fast.');
    const card = cardFromConcept("Book", c);
    expect(card.also).toEqual(["Store", "Buffer"]);
    expect(card.back).toBe("Fast.");
    expect(cardFromConcept("Book", parseConcepts("- **x** — y")[0]).also).toBeUndefined();
  });
  it("concept lines in the Glossary deck: the concept has a card with aliases, its aliases none", () => {
    const concepts = parseConcepts("- **Cache** / **Store** — Fast.\n- **Lone**");
    const deck = cardsFromGlossary(bookEntries({}, concepts));
    expect(deck.map((c) => [c.front, c.also ?? []])).toEqual([["Cache", ["Store"]], ["Lone", []]]);
  });
});
