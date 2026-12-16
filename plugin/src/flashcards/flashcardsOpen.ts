// Opening the Flashcards view.

import type { App } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import type { FlashcardLayout } from "../core/flashcardFields";
import type { FlashcardSourceId } from "./flashcardsSource";
import { openGeneratedView } from "../glossary";

export { VIEW_TYPE_FLASHCARDS };

/** Open (or reuse) the Flashcards view from `source` for the book at `root` in the main area; the deck is shuffled afresh. */
export const openFlashcards = (app: App, root: string, source: FlashcardSourceId = "glossary", layout?: FlashcardLayout): Promise<void> =>
  openGeneratedView(app, VIEW_TYPE_FLASHCARDS, root, { source, ...(layout ? { layout } : {}) });
