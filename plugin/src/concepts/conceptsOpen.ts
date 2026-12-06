// Opening the Concepts page.

import type { App } from "obsidian";
import { VIEW_TYPE_CONCEPTS } from "../core/viewTypes";
import { openGeneratedView } from "../glossary";

export { VIEW_TYPE_CONCEPTS };

/** Open (or reuse) the Concepts page for the book at `root` in the main area. */
export const openConcepts = (app: App, root: string): Promise<void> => openGeneratedView(app, VIEW_TYPE_CONCEPTS, root);
