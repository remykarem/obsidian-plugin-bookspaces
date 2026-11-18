// Stale-line guard and atomic write for BOOKSPACE.md edits.

import { Notice, type App, type TFile } from "obsidian";
import type { EditResult } from "./edits";
import { parseBookspace, walkEntries } from "../core/parser";

/** What we expect to find at a line. `raw` (the exact line text) catches shifted duplicates. */
export type Expect = { type: "entry" | "part" | "separator"; title?: string; raw?: string };

/** What is at this line of the text right now? Used to detect a stale line number. */
export function describeAt(text: string, line: number): Expect | null {
  const book = parseBookspace(text);
  const raw = text.split(/\r?\n/)[line];
  for (const n of book.nodes) {
    if (n.line === line) {
      return n.type === "separator" ? { type: "separator", raw } : { type: n.type, title: n.title, raw };
    }
  }
  let found: Expect | null = null;
  walkEntries(book.nodes, (e) => {
    if (e.line === line) found = { type: "entry", title: e.title, raw };
  });
  return found;
}

/** Does what is at the line now still match what the panel expected? */
export function matchesExpect(now: Expect | null, expect: Expect): boolean {
  if (!now || now.type !== expect.type) return false;
  if (expect.title !== undefined && now.title !== expect.title) return false;
  if (expect.raw !== undefined && now.raw !== expect.raw) return false;
  return true;
}

/**
 * Atomic read-modify-write of a BOOKSPACE.md. The panel works from line numbers it read earlier;
 * if the file changed since (sync, a hand edit), `expect` no longer matches and nothing is written.
 */
export async function applyEdit(
  app: App,
  manifest: TFile,
  line: number | null,
  expect: Expect | null,
  fn: (text: string) => EditResult | null,
): Promise<EditResult | null> {
  const box: { result: EditResult | null; stale: boolean } = { result: null, stale: false };
  await app.vault.process(manifest, (text) => {
    if (line !== null && expect && !matchesExpect(describeAt(text, line), expect)) {
      box.stale = true;
      return text;
    }
    box.result = fn(text);
    return box.result ? box.result.text : text;
  });
  if (box.stale) new Notice(`${manifest.name} changed since the panel was drawn. Nothing was changed; please try again.`);
  else if (!box.result) new Notice("That change isn't possible here.");
  return box.result;
}
