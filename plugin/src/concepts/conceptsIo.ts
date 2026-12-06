// Reading and writing a book's BOOKSPACE_CONCEPTS.md. Every write is one atomic read-modify-write that is refused when the line it targets changed.

import { Notice, TFile, type App } from "obsidian";
import { CONCEPTS_NAME } from "../core/manifestName";
import { appendConcept, removeConceptLine, replaceConceptLine, type ConceptExpect } from "../core/concepts";
import { conceptsPath } from "../glossary";

/** The concepts file of the book at `root`, or null when it does not exist yet. */
export function conceptsFile(app: App, root: string): TFile | null {
  const f = app.vault.getAbstractFileByPath(conceptsPath(root));
  return f instanceof TFile ? f : null;
}

/** The file's text; empty when there is no file or it cannot be read. */
export async function readConceptsText(app: App, root: string): Promise<string> {
  const f = conceptsFile(app, root);
  if (!f) return "";
  try {
    return await app.vault.cachedRead(f);
  } catch {
    return "";
  }
}

const fail = (e: unknown) => {
  new Notice(`Couldn't update ${CONCEPTS_NAME}: ${e instanceof Error ? e.message : String(e)}`);
  return false;
};

/** Add `- **term** — definition` at the end, creating the file when it is missing. True when written. */
export async function addConceptTo(app: App, root: string, term: string, definition: string): Promise<boolean> {
  try {
    const f = conceptsFile(app, root);
    if (f) await app.vault.process(f, (t) => appendConcept(t, term, definition));
    else {
      try {
        await app.vault.create(conceptsPath(root), appendConcept("", term, definition));
      } catch (e) {
        const again = conceptsFile(app, root); // it appeared meanwhile (sync, another window): add to it
        if (!again) throw e;
        await app.vault.process(again, (t) => appendConcept(t, term, definition));
      }
    }
    return true;
  } catch (e) {
    return fail(e);
  }
}

async function editLine(app: App, root: string, change: (text: string) => string | null): Promise<boolean> {
  const f = conceptsFile(app, root);
  if (!f) {
    new Notice(`${CONCEPTS_NAME} is gone. Nothing was changed.`);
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
  if (stale) new Notice(`${CONCEPTS_NAME} changed since the list was drawn. Nothing was changed; please try again.`);
  return !stale;
}

/** Rewrite the concept on `line` (which must still hold `expect`). */
export const editConceptIn = (app: App, root: string, line: number, expect: ConceptExpect, term: string, definition: string): Promise<boolean> =>
  editLine(app, root, (t) => replaceConceptLine(t, line, expect, term, definition));

/** Remove the concept on `line` (which must still hold `expect`). */
export const deleteConceptIn = (app: App, root: string, line: number, expect: ConceptExpect): Promise<boolean> =>
  editLine(app, root, (t) => removeConceptLine(t, line, expect));
