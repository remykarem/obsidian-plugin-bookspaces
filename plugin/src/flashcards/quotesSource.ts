// The Quotes page as a source of flashcards: one card per quote, the same quotes the Quotes page shows.

import { MarkdownRenderer, TFile, type App } from "obsidian";
import { isBookFile } from "../core/manifestName";
import { assertNever, type FlashcardField } from "../core/flashcardFields";
import { pageTitle } from "../vault/vaultIndex";
import type { PageQuote } from "../core/quotes";
import { QuotesModel, openQuote } from "../quotes";
import type { Card } from "./deck";
import { drawMuted, drawTerm } from "./flashcardsFields";
import type { FlashcardSource } from "./flashcardsSource";

/** Front: the comment (empty when the quote has none, and the card is then only its back). Back: the quote, from its page. */
export const cardFromQuote = (q: PageQuote): Card<PageQuote> => ({ front: q.comment.trim(), back: q.text, from: q.source, ...(q.heading ? { heading: q.heading } : {}), source: q });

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
    async load(loaded, _books, _layout) {
      const cards = (await model.quotes(loaded)).map((q) => {
        const f = q.origin === "page" ? app.vault.getAbstractFileByPath(q.path) : null;
        return { ...cardFromQuote(q), ...(f instanceof TFile ? { pageTitle: pageTitle(app, f) } : {}) };
      });
      return { loading: false, cards };
    },
    key: (c) => quoteCardKey(quoteOf(c)),
    fieldText(c, field: FlashcardField) {
      const q = quoteOf(c);
      switch (field) {
        case "comment":
          return c.front;
        case "quote":
          return c.back;
        case "reference":
          return q.reference ?? "";
        case "tags":
          return (q.tags ?? []).map((t) => `#${t}`).join(" ");
        case "heading":
          return c.heading ?? "";
        case "pageTitle":
          return c.pageTitle ?? "";
        case "term":
        case "definition":
        case "aliases":
          return "";
        default:
          return assertNever(field);
      }
    },
    drawField(el, c, field, ctx) {
      const q = quoteOf(c);
      switch (field) {
        case "comment":
          return drawTerm(el, c.front);
        case "quote":
          void MarkdownRenderer.render(app, q.text, el.createDiv({ cls: "bookspaces-fc-quote" }), q.path, ctx.owner);
          // The reference stays with the quote, unless the page shows it as a field of its own.
          if (q.reference && !ctx.page.includes("reference")) el.createDiv({ cls: "bookspaces-fc-quote-ref", text: `— ${q.reference}` });
          return;
        case "reference":
          if (q.reference) el.createDiv({ cls: "bookspaces-fc-quote-ref", text: `— ${q.reference}` });
          return;
        case "tags":
          return drawMuted(el, "tags", this.fieldText(c, "tags", ctx.layout));
        case "heading":
          return drawMuted(el, "heading", c.heading ?? "");
        case "pageTitle":
          return drawMuted(el, "pagetitle", c.pageTitle ?? "");
        case "term":
        case "definition":
        case "aliases":
          return;
        default:
          return assertNever(field);
      }
    },
    openFrom: (a, c) => void openQuote(a, quoteOf(c).path, quoteOf(c)),
  };
}
