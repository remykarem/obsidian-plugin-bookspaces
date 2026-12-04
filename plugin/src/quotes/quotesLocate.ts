// Click on a quote's source: open the page and select the quote.

import type { App } from "obsidian";
import { openAtTarget, openFromGeneratedView, type Locate } from "../glossary";
import { relocateQuote, type Quote } from "../core/quotes";

/** The quote in the page text now (the editor buffer can be newer than the scan): the same text nearest its old line. */
export const locateQuote =
  (quote: Pick<Quote, "text" | "line">): Locate =>
  (text) => {
    const q = relocateQuote(text, quote);
    return q && { from: q.start, to: q.end, line: q.line };
  };

/** Open the page at `path`, scrolled to the quote and selecting it; a quote that is gone opens the page at its old line. */
export function openQuote(app: App, path: string, quote: Pick<Quote, "text" | "line">): Promise<void> {
  return openAtTarget(app, path, locateQuote(quote), quote.line, (f, st) => openFromGeneratedView(app, f, st));
}
