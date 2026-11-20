// Opening the Tags page.

import type { App } from "obsidian";
import { openGeneratedView } from "../glossary";

export const VIEW_TYPE_TAGS = "bookspaces-tags";

/** Open (or reuse) the Tags page for the book at `root` in the main area. */
export const openTags = (app: App, root: string): Promise<void> => openGeneratedView(app, VIEW_TYPE_TAGS, root);
