// Opening the Flashcards view.

import type { App } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { openGeneratedView } from "../glossary";

export { VIEW_TYPE_FLASHCARDS };

/** Open (or reuse) the Flashcards view for the book at `root` in the main area; the deck is shuffled afresh. */
export const openFlashcards = (app: App, root: string): Promise<void> => openGeneratedView(app, VIEW_TYPE_FLASHCARDS, root);
