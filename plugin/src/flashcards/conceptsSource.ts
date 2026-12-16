// The Concepts page as a source of flashcards: one card per concept; a concept without a definition has an empty back.

import { MarkdownRenderer, type App } from "obsidian";
import { findConcept, parseConcepts, termKey, type Concept } from "../core/concepts";
import { ConceptsModel } from "../concepts";
import { conceptsPath, openAtTarget, openFromGeneratedView } from "../glossary";
import type { Card } from "./deck";
import { assertNever, type FlashcardField } from "../core/flashcardFields";
import { drawAlso } from "./flashcardsAlso";
import { aliasesText, definitionText, drawAutoAlso, drawTerm } from "./flashcardsFields";
import type { FlashcardSource } from "./flashcardsSource";

/** What a concept card was made from: the concept and the book it is in. */
export interface ConceptCardSource {
  root: string;
  concept: Concept;
}

/** Front: the term. Back: the definition (nothing for a concept still to be defined), from "Concepts". */
export const cardFromConcept = (root: string, concept: Concept): Card<ConceptCardSource> => ({
  front: concept.term,
  back: concept.definition,
  ...(concept.aliases?.length ? { also: concept.aliases.map((a) => a.term) } : {}),
  from: "Concepts",
  source: { root, concept },
});

/** Identifies a card across reloads (lines shift as the file is edited; the term does not). */
export const conceptCardKey = (s: ConceptCardSource): string => `${s.root}|${termKey(s.concept.term)}`;

export function conceptsSource(app: App): FlashcardSource {
  const model = new ConceptsModel(app);
  const listeners = new Set<() => void>();
  const srcOf = (c: { source: unknown }) => c.source as ConceptCardSource;
  return {
    id: "concepts",
    label: "Concepts",
    emptyMessage: "This book has no concepts yet.",
    unavailable: (loaded) => (loaded.book.options.concepts ? null : "Concepts are turned off for this book."),
    fileEvent: () => listeners.forEach((cb) => cb()), // the file has no change signal of its own: any vault event asks for a re-read
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    async load(loaded, _books, _layout) {
      return { loading: false, cards: (await model.list(loaded)).map((c) => cardFromConcept(loaded.root, c)) };
    },
    key: (c) => conceptCardKey(srcOf(c)),
    fieldText(c, field: FlashcardField, layout) {
      switch (field) {
        case "term":
          return c.front;
        case "definition":
          return definitionText(c, layout);
        case "aliases":
          return aliasesText(c);
        // A concept line has no page, so there is no nearest heading and no page title; the quote fields are the Quotes'.
        case "heading":
        case "pageTitle":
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
          if (c.back) void MarkdownRenderer.render(app, c.back, el.createDiv({ cls: "bookspaces-fc-concept" }), conceptsPath(srcOf(c).root), ctx.owner);
          return;
        case "aliases":
          return drawAlso(el, c);
        case "heading":
        case "pageTitle":
        case "quote":
        case "comment":
        case "reference":
        case "tags":
          return;
        default:
          return assertNever(field);
      }
    },
    openFrom(a, c) {
      const s = srcOf(c);
      const locate = (text: string) => {
        const hit = findConcept(parseConcepts(text), s.concept.term);
        return hit ? { from: hit.start + 2, to: hit.end - 2, line: hit.line } : null;
      };
      void openAtTarget(a, conceptsPath(s.root), locate, s.concept.line, (f, st) => openFromGeneratedView(a, f, st));
    },
  };
}
