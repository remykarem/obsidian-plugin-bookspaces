// Reading and writing a book's BOOKSPACE_QUOTES.md (the inbox of loose quotes). Every write is one atomic read-modify-write; edits are refused when the block they target changed.

import { Notice, TFile, type App } from "obsidian";
import { QUOTES_NAME } from "../core/manifestName";
import { appendQuote, parseInbox, removeQuote, replaceQuote, type InboxDraft, type InboxQuote, type InboxRef } from "../core/quotesInbox";

/** Where the inbox of the book at `root` lives (it may not exist yet). */
export const quotesInboxPath = (root: string): string => (root ? `${root}/${QUOTES_NAME}` : QUOTES_NAME);

/** The inbox file of the book at `root`, or null when it does not exist yet. */
export function quotesInboxFile(app: App, root: string): TFile | null {
  const f = app.vault.getAbstractFileByPath(quotesInboxPath(root));
  return f instanceof TFile ? f : null;
}

/** The inbox's text; empty when there is no file or it cannot be read. */
export async function readQuotesInboxText(app: App, root: string): Promise<string> {
  const f = quotesInboxFile(app, root);
  if (!f) return "";
  try {
    return await app.vault.cachedRead(f);
  } catch {
    return "";
  }
}

/** The inbox's quotes in file order. */
export async function readInboxQuotes(app: App, root: string): Promise<InboxQuote[]> {
  return parseInbox(await readQuotesInboxText(app, root));
}

const fail = (e: unknown) => {
  new Notice(`Couldn't update ${QUOTES_NAME}: ${e instanceof Error ? e.message : String(e)}`);
  return false;
};

/** Add a quote at the end of the inbox, creating the file when it is missing. True when written. */
export async function addInboxQuote(app: App, root: string, q: InboxDraft): Promise<boolean> {
  try {
    const f = quotesInboxFile(app, root);
    if (f) await app.vault.process(f, (t) => appendQuote(t, q));
    else {
      try {
        await app.vault.create(quotesInboxPath(root), appendQuote("", q));
      } catch (e) {
        const again = quotesInboxFile(app, root); // it appeared meanwhile (sync, another window): add to it
        if (!again) throw e;
        await app.vault.process(again, (t) => appendQuote(t, q));
      }
    }
    return true;
  } catch (e) {
    return fail(e);
  }
}

async function editBlock(app: App, root: string, change: (text: string) => string | null): Promise<boolean> {
  const f = quotesInboxFile(app, root);
  if (!f) {
    new Notice(`${QUOTES_NAME} is gone. Nothing was changed.`);
    return false;
  }
  let stale = false;
  try {
    await app.vault.process(f, (text) => {
      const next = change(text);
      if (next === null) stale = true;
      return next ?? text;
    });
  } catch (e) {
    return fail(e);
  }
  if (stale) new Notice(`${QUOTES_NAME} changed since the list was drawn. Nothing was changed; please try again.`);
  return !stale;
}

/** Rewrite the quote `ref` points at (which must still be there as drawn). */
export const editInboxQuote = (app: App, root: string, ref: InboxRef, q: InboxDraft): Promise<boolean> => editBlock(app, root, (t) => replaceQuote(t, ref, q));

/** Remove the quote `ref` points at (which must still be there as drawn). */
export const deleteInboxQuote = (app: App, root: string, ref: InboxRef): Promise<boolean> => editBlock(app, root, (t) => removeQuote(t, ref));
