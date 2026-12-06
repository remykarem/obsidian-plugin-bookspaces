// "Create page" from the toolbar or entry menu: a new empty page, added as an entry below the
// current entry (after its subtree) or at the end of the book, then opened by the caller.

import type { App, TFile } from "obsidian";
import { addEntry, addEntryBelowSeparator, removeEntry } from "../edits/edits";
import { applyEdit } from "../edits/guardedWrite";
import { promptText } from "../panel/menus/dialogs";
import { createPageForStub } from "./pageCreation";

export interface PageBelowTarget {
  manifest: TFile;
  root: string;
  /**
   * What to go below; null puts the page at the end of the book. An entry: after its subtree. A part: first under
   * its heading. A separator: first after it (its title is then ignored).
   */
  below: { line: number; title: string; raw: string; type: "entry" | "part" | "separator" } | null;
}

/** Add the bare stub `- Title` below the entry (or at the end). Returns its line, or null. */
async function addStub(app: App, t: PageBelowTarget, title: string): Promise<number | null> {
  const { below } = t;
  const res = await applyEdit(
    app,
    t.manifest,
    below ? below.line : null,
    below ? { type: below.type, ...(below.type === "separator" ? {} : { title: below.title }), raw: below.raw } : null,
    (text) =>
      below?.type === "separator"
        ? addEntryBelowSeparator(text, title, below.line)
        : addEntry(text, title, below ? below.line : null, "sibling-after"),
  );
  return res ? res.line : null;
}

/** Take the stub back out again when its page could not be created (cancelled folder pick, failure). */
export async function dropStub(app: App, manifest: TFile, line: number, title: string): Promise<void> {
  await applyEdit(app, manifest, line, { type: "entry", title }, (text) => removeEntry(text, line));
}

/**
 * Ask for a title, add the entry, and create its page the way a stub's page is created: the file
 * is named after the title (never overwriting; a taken name gets " 2"), empty, in the folder the
 * book's `bookspaceNewPages` option says. The entry becomes a link to it. Returns the new file,
 * or null if cancelled or impossible (the manifest is then left as it was).
 */
export async function createPageBelow(app: App, t: PageBelowTarget): Promise<TFile | null> {
  const title = await promptText(app, "New page", "Title");
  if (!title) return null;
  const stubTitle = title.replace(/[\r\n]+/g, " ").trim();
  const line = await addStub(app, t, stubTitle);
  if (line === null) return null;
  const file = await createPageForStub(app, t.manifest, t.root, { line, title: stubTitle });
  if (!file) await dropStub(app, t.manifest, line, stubTitle);
  return file;
}
