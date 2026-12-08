// The Glossary as a source of flashcards: one card per Glossary line.

import type { App } from "obsidian";
import { GlossaryModel, drawSentence, openFromGeneratedView, openGlossaryEntry, type GlossaryEntry } from "../glossary";
import { cardsFromGlossary, glossaryCardKey } from "./flashcardsCards";
import { drawAlso } from "./flashcardsAlso";
import type { FlashcardSource } from "./flashcardsSource";

export function glossarySource(app: App): FlashcardSource {
  const model = new GlossaryModel(app);
  const entryOf = (c: { source: unknown }) => c.source as GlossaryEntry;
  return {
    id: "glossary",
    label: "Glossary",
    emptyMessage: "This book has no glossary terms yet.",
    unavailable: (loaded) => (loaded.book.options.glossary ? null : "The glossary is turned off for this book."),
    fileEvent: (kind, f, old) => model.fileEvent(kind, f, old),
    subscribe: (cb) => model.subscribe(cb),
    async load(loaded, books) {
      const d = model.data(loaded, books);
      return { loading: d.loading, cards: cardsFromGlossary(d.entries) };
    },
    key: (c) => glossaryCardKey(entryOf(c)),
    drawBack: (el, c) => {
      drawAlso(el, c);
      if (c.back) drawSentence(el.createSpan(), c.back, c.backBold ?? [0, 0]);
    },
    openFrom: (a, c) => void openGlossaryEntry(a, entryOf(c), (f, st) => openFromGeneratedView(a, f, st)),
  };
}
