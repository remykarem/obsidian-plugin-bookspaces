// The Quotes page as a source of flashcards: one card per quote, the same quotes the Quotes page shows.

import { MarkdownRenderer, type App } from "obsidian";
import { isBookFile } from "../core/manifestName";
import type { PageQuote } from "../core/quotes";
import { QuotesModel, openQuote } from "../quotes";
import type { Card } from "./deck";
import type { FlashcardSource } from "./flashcardsSource";

/** Front: the comment (empty when the quote has none, and the card is then only its back). Back: the quote, from its page. */
export const cardFromQuote = (q: PageQuote): Card<PageQuote> => ({ front: q.comment.trim(), back: q.text, from: q.source, source: q });

/** Identifies a card across rescans (lines shift as a page is edited; its page and its text do not). */
export const quoteCardKey = (q: Pick<PageQuote, "path" | "text">): string => `${q.path}|${q.text}`;

export function quotesSource(app: App): FlashcardSource {
  const model = new QuotesModel(app);
  const listeners = new Set<() => void>();
  const quoteOf = (c: { source: unknown }) => c.source as PageQuote;
  return {
    id: "quotes",
    label: "Quotes",
    emptyMessage: "This book has no quotes yet.",
    unavailable: (loaded) => (loaded.book.options.quotes ? null : "Quotes are turned off for this book."),
    fileEvent(kind, f, old) {
      model.fileEvent(kind, f, old);
      if (kind === "modify" || isBookFile(f.name)) listeners.forEach((cb) => cb()); // the Quotes model has no change signal of its own
    },
    reset: () => model.reset(),
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    async load(loaded) {
      return { loading: false, cards: (await model.quotes(loaded)).map(cardFromQuote) };
    },
    key: (c) => quoteCardKey(quoteOf(c)),
    drawBack(el, c, owner) {
      const q = quoteOf(c);
      void MarkdownRenderer.render(app, q.text, el.createDiv({ cls: "bookspaces-fc-quote" }), q.path, owner);
      if (q.reference) el.createDiv({ cls: "bookspaces-fc-quote-ref", text: `— ${q.reference}` });
    },
    openFrom: (a, c) => void openQuote(a, quoteOf(c).path, quoteOf(c)),
  };
}
