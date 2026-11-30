// What each shared entry action does when picked. The right-click menu and the toolbar both call
// `runEntryAction`; with no current entry (`row` null) the add actions act at the end of the book.

import { createPageBelow } from "../../bookCreation/createPageBelow";
import {
  addEntry,
  appendSeparator,
  insertPartBelow,
  insertSeparatorBelow,
  makeStub,
  removeEntry,
  type EditResult,
} from "../../edits/edits";
import { applyEdit } from "../../edits/guardedWrite";
import type { LoadedBook } from "../../vault/books";
import type { EntryRow } from "../rowRenderer";
import type { EntryActionId } from "./entryActions";
import { promptThenRun, type MenuHost, type Run } from "./menuHost";

export interface FlowCtx {
  host: MenuHost;
  loaded: LoadedBook;
  /** The current entry, or null. */
  row: EntryRow | null;
  /** The manifest text the row's line numbers belong to. */
  text: string;
}

const rawLine = (c: FlowCtx, row: EntryRow): string => c.text.split(/\r?\n/)[row.line];

/** An edit guarded against a stale line (for the entry), or unguarded (the end of the book), then a refresh. */
export function runFor(host: MenuHost, loaded: LoadedBook, row: EntryRow | null, text: string): Run {
  const expect = row ? { type: "entry" as const, title: row.title, raw: text.split(/\r?\n/)[row.line] } : null;
  return (fn: (t: string) => EditResult | null) =>
    void applyEdit(host.app, loaded.manifest, row ? row.line : null, expect, fn).then(() => host.refreshSoon());
}

function createPage(c: FlowCtx): void {
  const { host, loaded, row } = c;
  const below = row ? { line: row.line, title: row.title, raw: rawLine(c, row) } : null;
  void createPageBelow(host.app, { manifest: loaded.manifest, root: loaded.root, below }).then((f) => {
    host.refreshSoon();
    if (f) void host.openFile(f);
  });
}

function addBelow(c: FlowCtx, run: Run): void {
  const { host, loaded, row } = c;
  if (!row) return void host.addAtEnd(loaded, "entry");
  const line = row.line;
  promptThenRun(host.app, run, `New stub after "${row.label}"`, (v) => (t) => addEntry(t, v, line, "sibling-after"));
}

function insertPartFlow(c: FlowCtx, run: Run): void {
  const { host, loaded, row } = c;
  if (!row) return void host.addAtEnd(loaded, "part");
  const line = row.line;
  promptThenRun(host.app, run, "New part", (v) => (t) => insertPartBelow(t, v, line));
}

/** Run one shared action. Needs a row for child, stub and remove (they do nothing without one). */
export function runEntryAction(c: FlowCtx, id: EntryActionId): void {
  const { host, loaded, row } = c;
  const run = runFor(host, loaded, row, c.text);
  const line = row?.line ?? -1;
  switch (id) {
    case "create":
      return createPage(c);
    case "below":
      return addBelow(c, run);
    case "child":
      if (row) promptThenRun(host.app, run, `New stub under "${row.label}"`, (v) => (t) => addEntry(t, v, line, "child"));
      return;
    case "stub":
      return row ? run((t) => makeStub(t, line)) : undefined;
    case "separator":
      return run((t) => (row ? insertSeparatorBelow(t, line) : appendSeparator(t)));
    case "part":
      return insertPartFlow(c, run);
    case "remove":
      return row ? run((t) => removeEntry(t, line)) : undefined;
  }
}
