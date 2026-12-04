// Opening the Quotes page.

import type { App } from "obsidian";
import { openGeneratedView } from "../glossary";

export const VIEW_TYPE_QUOTES = "bookspaces-quotes";

/** Open (or reuse) the Quotes page for the book at `root` in the main area. */
export const openQuotes = (app: App, root: string): Promise<void> => openGeneratedView(app, VIEW_TYPE_QUOTES, root);
