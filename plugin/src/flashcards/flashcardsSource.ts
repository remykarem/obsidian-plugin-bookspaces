// What the Flashcards view needs from a source of cards (the Glossary, the Quotes, the Concepts, ...). The view knows only this.

import type { App, Component, TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import type { FlashcardField, FlashcardLayout, FlashcardSourceId } from "../core/flashcardFields";
import type { Card } from "./deck";

export type { FlashcardSourceId };

/** What a field is drawn into: the component that owns rendered Markdown, the layout and the page the field is on. */
export interface DrawContext {
  owner: Component;
  layout: FlashcardLayout;
  /** The fields showing on this face, in order. */
  page: readonly FlashcardField[];
}

export interface CardsData {
  /** The source is still scanning: nothing to build a deck from yet. */
  loading: boolean;
  cards: Card[];
}

export interface FlashcardSource {
  readonly id: FlashcardSourceId;
  /** Shown in the tab title: "Flashcards · Glossary · Book". */
  readonly label: string;
  /** Shown when the book has no cards. */
  readonly emptyMessage: string;
  /** Why this book cannot give a deck (its option is off), or null. */
  unavailable(loaded: LoadedBook): string | null;
  /** Follow a vault event, so the next `load` is fresh. */
  fileEvent(kind: "create" | "modify" | "rename" | "delete", f: TAbstractFile, oldPath?: string): void;
  /** Obsidian re-indexed everything: forget what was cached. */
  reset?(): void;
  /** Call `cb` when the source's data may have changed; returns the unsubscribe. */
  subscribe(cb: () => void): () => void;
  /** `layout` lets a source skip work for fields no page shows (the nearest heading needs the page text). */
  load(loaded: LoadedBook, books: LoadedBook[], layout?: FlashcardLayout): Promise<CardsData>;
  /** Identifies a card across reloads, so a card whose source is gone can be dropped. */
  key(card: Card): string;
  /** The text of a field for a card, "" when it has nothing to show (such a field is skipped, and a page of only those is skipped). */
  fieldText(card: Card, field: FlashcardField, layout: FlashcardLayout): string;
  /** Draw a field of a card into `el` (a face's text area), styled by its kind. Anything rendered is owned by `ctx.owner`. */
  drawField(el: HTMLElement, card: Card, field: FlashcardField, ctx: DrawContext): void;
  /** Open the page the card came from. */
  openFrom(app: App, card: Card): void;
}
