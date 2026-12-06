// What the Flashcards view needs from a source of cards (the Glossary, the Quotes, the Concepts, ...). The view knows only this.

import type { App, Component, TAbstractFile } from "obsidian";
import type { LoadedBook } from "../vault/books";
import type { Card } from "./deck";

export type FlashcardSourceId = "glossary" | "quotes" | "concepts";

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
  load(loaded: LoadedBook, books: LoadedBook[]): Promise<CardsData>;
  /** Identifies a card across reloads, so a card whose source is gone can be dropped. */
  key(card: Card): string;
  /** Fill the back face's text area. `owner` owns anything rendered (Markdown) and is released with the deck. */
  drawBack(el: HTMLElement, card: Card, owner: Component): void;
  /** Open the page the card came from. */
  openFrom(app: App, card: Card): void;
}
