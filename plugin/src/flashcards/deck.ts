// A deck of flashcards, whatever it is made from. Pure: no Obsidian, no DOM.

/** One card. `source` is what the card was made from, so a view can act on it (open the page it came from). */
export interface Card<T = unknown> {
  front: string;
  /** The answer; empty when there is nothing to show. */
  back: string;
  /** Part of `back` to show in bold (start, end exclusive), if any. */
  backBold?: readonly [number, number];
  /** Other forms of the term (its aliases), shown on the back above the answer. */
  also?: readonly string[];
  /** The plain text of the nearest heading above the term or quote on its page, when the layout asked for it. */
  heading?: string;
  /** The title of the page it comes from (the "Page title" field). */
  pageTitle?: string;
  /** Where the card comes from, shown under the answer. */
  from: string;
  source: T;
}

/** A random number in [0, 1). */
export type Rng = () => number;

/** A shuffled copy (Fisher-Yates). */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every card once, in random order. */
export const buildDeck = <T>(cards: readonly Card<T>[], rng: Rng = Math.random): Card<T>[] => shuffle(cards, rng);

/** The index after `i` in a deck of `n`, wrapping to the first. */
export const nextIndex = (i: number, n: number): number => (n <= 0 ? 0 : (i + 1) % n);

/** The index before `i` in a deck of `n`, wrapping to the last. */
export const prevIndex = (i: number, n: number): number => (n <= 0 ? 0 : (i - 1 + n) % n);

/** "3 / 24" for the card at index `i` of `n`. */
export const counterText = (i: number, n: number): string => `${i + 1} / ${n}`;

export interface Pruned<T> {
  cards: Card<T>[];
  /** The index of the card now showing (the next card when the current one went; kept inside the deck). */
  pos: number;
  /** The card that was showing is gone. */
  currentGone: boolean;
  changed: boolean;
}

/** Drop the cards `keep` rejects without reordering the others, keeping the position on the same card where possible. */
export function pruneDeck<T>(cards: readonly Card<T>[], pos: number, keep: (c: Card<T>) => boolean): Pruned<T> {
  const kept = cards.filter(keep);
  if (kept.length === cards.length) return { cards: [...cards], pos, currentGone: false, changed: false };
  const currentGone = !keep(cards[pos]);
  const before = cards.slice(0, pos).filter(keep).length;
  return { cards: kept, pos: Math.min(before, Math.max(0, kept.length - 1)), currentGone, changed: true };
}
