// The Glossary as a source of flashcards: one card per Glossary line.

import type { App } from "obsidian";
import { TFile } from "obsidian";
import { assertNever, layoutHas, type FlashcardField } from "../core/flashcardFields";
import { nearestHeading } from "../core/headings";
import { GlossaryModel, drawSentence, openFromGeneratedView, openGlossaryEntry, type GlossaryEntry } from "../glossary";
import type { Card } from "./deck";
import { cardsFromGlossary, glossaryCardKey } from "./flashcardsCards";
import { aliasesText, definitionText, drawAutoAlso, drawMuted, drawTerm } from "./flashcardsFields";
import { drawAlso } from "./flashcardsAlso";
import type { FlashcardSource } from "./flashcardsSource";

export function glossarySource(app: App): FlashcardSource {
  const model = new GlossaryModel(app);
  const entryOf = (c: { source: unknown }) => c.source as GlossaryEntry;
  /** The cards with their nearest heading, read from each page's text (concept lines have no page). */
  async function withHeadings(cards: Card<GlossaryEntry>[]): Promise<Card<GlossaryEntry>[]> {
    const texts = new Map<string, string | null>();
    for (const c of cards) {
      const e = c.source;
      if (e.concept || texts.has(e.path)) continue;
      const f = app.vault.getAbstractFileByPath(e.path);
      texts.set(e.path, f instanceof TFile ? await app.vault.cachedRead(f) : null);
    }
    return cards.map((c) => {
      const text = texts.get(c.source.path);
      return text ? { ...c, heading: nearestHeading(text, c.source.line) } : c;
    });
  }
  return {
    id: "glossary",
    label: "Glossary",
    emptyMessage: "This book has no glossary terms yet.",
    unavailable: (loaded) => (loaded.book.options.glossary ? null : "The glossary is turned off for this book."),
    fileEvent: (kind, f, old) => model.fileEvent(kind, f, old),
    subscribe: (cb) => model.subscribe(cb),
    async load(loaded, books, layout) {
      const d = model.data(loaded, books);
      const cards = cardsFromGlossary(d.entries);
      return { loading: d.loading, cards: layout && layoutHas(layout, "heading") && !d.loading ? await withHeadings(cards) : cards };
    },
    key: (c) => glossaryCardKey(entryOf(c)),
    fieldText(c, field: FlashcardField, layout) {
      switch (field) {
        case "term":
          return c.front;
        case "definition":
          return definitionText(c, layout);
        case "aliases":
          return aliasesText(c);
        case "heading":
          return c.heading ?? "";
        case "pageTitle":
          return c.pageTitle ?? "";
        case "quote":
        case "comment":
        case "reference":
        case "tags":
          return "";
        default:
          return assertNever(field);
      }
    },
    drawField(el, c, field, ctx) {
      switch (field) {
        case "term":
          return drawTerm(el, c.front);
        case "definition":
          drawAutoAlso(el, c, ctx.layout);
          if (c.back) drawSentence(el.createSpan(), c.back, c.backBold ?? [0, 0]);
          return;
        case "aliases":
          return drawAlso(el, c);
        case "heading":
          return drawMuted(el, "heading", c.heading ?? "");
        case "pageTitle":
          return drawMuted(el, "pagetitle", c.pageTitle ?? "");
        case "quote":
        case "comment":
        case "reference":
        case "tags":
          return;
        default:
          return assertNever(field);
      }
    },
    openFrom: (a, c) => void openGlossaryEntry(a, entryOf(c), (f, st) => openFromGeneratedView(a, f, st)),
  };
}
