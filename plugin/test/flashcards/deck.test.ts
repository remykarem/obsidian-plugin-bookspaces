import { describe, expect, it } from "vitest";
import { buildDeck, counterText, nextIndex, prevIndex, pruneDeck, shuffle, type Card } from "../../src/flashcards/deck";
import { cardFromGlossary, glossaryCardKey } from "../../src/flashcards/flashcardsCards";
import type { GlossaryEntry } from "../../src/glossary";

/** A small seeded generator (mulberry32), so shuffles are repeatable. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cards = (n: number): Card<number>[] => Array.from({ length: n }, (_, i) => ({ front: `t${i}`, back: `b${i}`, from: "P", source: i }));

describe("shuffle", () => {
  it("keeps every item exactly once and does not touch the input", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const copy = [...input];
    const out = shuffle(input, seeded(1));
    expect([...out].sort((a, b) => a - b)).toEqual(copy);
    expect(input).toEqual(copy);
  });

  it("is deterministic for a seed and differs between seeds", () => {
    const input = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffle(input, seeded(7))).toEqual(shuffle(input, seeded(7)));
    expect(shuffle(input, seeded(7))).not.toEqual(shuffle(input, seeded(8)));
  });

  it("uses the generator: always 0 rotates, always just below 1 keeps the order", () => {
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffle([1, 2, 3, 4], () => 0.999999)).toEqual([1, 2, 3, 4]);
  });

  it("handles empty and single decks", () => {
    expect(shuffle([], seeded(1))).toEqual([]);
    expect(shuffle(["a"], seeded(1))).toEqual(["a"]);
  });

  it("reaches every ordering of three items (a fair Fisher-Yates)", () => {
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) seen.add(shuffle([1, 2, 3], seeded(s)).join());
    expect(seen.size).toBe(6);
  });
});

describe("buildDeck", () => {
  it("has every card exactly once", () => {
    const deck = buildDeck(cards(12), seeded(3));
    expect(deck.map((c) => c.source).sort((a, b) => a - b)).toEqual(cards(12).map((c) => c.source));
  });
});

describe("indexes and counter", () => {
  it("wrap around at both ends", () => {
    expect(nextIndex(0, 3)).toBe(1);
    expect(nextIndex(2, 3)).toBe(0);
    expect(prevIndex(1, 3)).toBe(0);
    expect(prevIndex(0, 3)).toBe(2);
    expect(nextIndex(0, 1)).toBe(0);
    expect(prevIndex(0, 1)).toBe(0);
    expect(nextIndex(0, 0)).toBe(0);
    expect(prevIndex(0, 0)).toBe(0);
  });

  it("counter reads 'position / total', counting from 1", () => {
    expect(counterText(0, 24)).toBe("1 / 24");
    expect(counterText(2, 24)).toBe("3 / 24");
  });
});

describe("pruneDeck", () => {
  it("changes nothing when every card stays", () => {
    const r = pruneDeck(cards(4), 2, () => true);
    expect(r).toMatchObject({ pos: 2, changed: false, currentGone: false });
  });

  it("drops cards without reordering, staying on the same card", () => {
    const r = pruneDeck(cards(5), 3, (c) => c.source !== 1);
    expect(r.cards.map((c) => c.source)).toEqual([0, 2, 3, 4]);
    expect(r.pos).toBe(2);
    expect(r.cards[r.pos].source).toBe(3);
    expect(r.currentGone).toBe(false);
  });

  it("moves on to the next card when the current one goes, and stays inside the deck at the end", () => {
    const mid = pruneDeck(cards(5), 2, (c) => c.source !== 2);
    expect(mid.cards[mid.pos].source).toBe(3);
    expect(mid.currentGone).toBe(true);
    const last = pruneDeck(cards(5), 4, (c) => c.source !== 4);
    expect(last.pos).toBe(3);
    expect(last.currentGone).toBe(true);
  });

  it("can empty the deck", () => {
    expect(pruneDeck(cards(2), 0, () => false)).toMatchObject({ cards: [], pos: 0, changed: true });
  });
});

describe("cards from glossary lines", () => {
  const entry = (o: Partial<GlossaryEntry>): GlossaryEntry =>
    ({ term: "Cache", sentence: "A cache is fast.", hl: [2, 7], lone: false, title: "Intro", path: "G/Intro.md", order: 0, start: 0, end: 0, line: 0, sentenceStart: 0, ...o }) as GlossaryEntry;

  it("front is the term, back the sentence with its bold range, from the page title", () => {
    const e = entry({});
    expect(cardFromGlossary(e)).toEqual({ front: "Cache", back: "A cache is fast.", backBold: [2, 7], pageTitle: "Intro", from: "Intro", source: e });
  });

  it("a lone term has an empty back but still says where it is from", () => {
    const c = cardFromGlossary(entry({ lone: true, sentence: "Cache", hl: [0, 5] }));
    expect(c.back).toBe("");
    expect(c.backBold).toBeUndefined();
    expect(c.from).toBe("Intro");
  });

  it("the key is the page and the lower-cased term", () => {
    expect(glossaryCardKey(entry({}))).toBe("G/Intro.md|cache");
  });
});
