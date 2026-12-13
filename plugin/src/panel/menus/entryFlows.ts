// What each shared entry action does when picked. The right-click menu and the toolbar both call
// `runEntryAction`; with no current row (`row` null) the add actions act at the end of the book.

import { createPageBelow } from "../../bookCreation/createPageBelow";
import { createPageForMissing } from "../../bookCreation/missingPage";
import { createPageForStub } from "../../bookCreation/pageCreation";
import {
  addEntry,
  appendSeparator,
  makeStub,
  removeEntry,
  removeStructural,
  type EditResult,
} from "../../edits/edits";
import { applyEdit } from "../../edits/guardedWrite";
import type { LoadedBook } from "../../vault/books";
import { renameRowFlow } from "../../titles/renameRowFlow";
import { expectOf, isStubRow, type CurrentRow } from "../selection";
import type { EntryActionId } from "./entryActions";
import { promptThenRun, type MenuHost, type Run } from "./menuHost";
import { moveToBookspaceFlow } from "./moveToBookspace";
import { partBelow, separatorBelow, stubBelow } from "./rowEdits";

export interface FlowCtx {
  host: MenuHost;
  loaded: LoadedBook;
  /** The current row (page, stub, Part heading, separator), or null. */
  row: CurrentRow | null;
  /** The manifest text the row's line numbers belong to. */
  text: string;
  /** The toolbar on a stub: "Create page" makes the stub's own page. (The right-click menu has a separate item for that.) */
  ownPage?: boolean;
}

/** An edit guarded against a stale line (for the row), or unguarded (the end of the book), then a refresh. */
export function runFor(host: MenuHost, loaded: LoadedBook, row: CurrentRow | null, text: string): Run {
  const expect = row ? expectOf(row, text) : null;
  return (fn: (t: string) => EditResult | null) =>
    void applyEdit(host.app, loaded.manifest, row ? row.line : null, expect, fn).then(() => host.refreshSoon());
}

/** Create the page a stub or missing link entry stands for (its own entry, not a new one), then open it. */
export function createOwnPage(c: FlowCtx): void {
  const { host, loaded, row, text } = c;
  if (row?.kind !== "entry") return;
  const entry = { line: row.line, title: row.title };
  const made =
    row.stub === "missing"
      ? createPageForMissing(host.app, loaded.manifest, loaded.root, { ...entry, raw: text.split(/\r?\n/)[row.line] })
      : createPageForStub(host.app, loaded.manifest, loaded.root, entry);
  void made.then((f) => {
    host.refreshSoon();
    if (f) void host.openFile(f);
  });
}

function createPage(c: FlowCtx): void {
  const { host, loaded, row } = c;
  const below = row ? { line: row.line, title: row.kind === "separator" ? "" : row.title, raw: expectOf(row, c.text).raw!, type: row.kind } : null;
  void createPageBelow(host.app, { manifest: loaded.manifest, root: loaded.root, below }).then((f) => {
    host.refreshSoon();
    if (f) void host.openFile(f);
  });
}

const stubPrompt = (row: CurrentRow): string =>
  row.kind === "entry" ? `New stub after "${row.label}"` : row.kind === "part" ? `New stub in "${row.title}"` : "New stub after the separator";

function addBelow(c: FlowCtx, run: Run): void {
  const { host, loaded, row } = c;
  if (!row) return void host.addAtEnd(loaded, "entry");
  promptThenRun(host.app, run, stubPrompt(row), (v) => (t) => stubBelow(row, v, t));
}

function insertPartFlow(c: FlowCtx, run: Run): void {
  const { host, loaded, row } = c;
  if (!row) return void host.addAtEnd(loaded, "part");
  promptThenRun(host.app, run, "New part", (v) => (t) => partBelow(row, v, t));
}

/** Run one shared action. Needs an entry for child and stub, any row for remove (they do nothing without one). */
export function runEntryAction(c: FlowCtx, id: EntryActionId): void {
  const { host, loaded, row } = c;
  const run = runFor(host, loaded, row, c.text);
  switch (id) {
    case "create":
      return row?.kind === "entry" && c.ownPage && isStubRow(row) ? createOwnPage(c) : createPage(c);
    case "below":
      return addBelow(c, run);
    case "child":
      if (row?.kind === "entry") {
        promptThenRun(host.app, run, `New stub under "${row.label}"`, (v) => (t) => addEntry(t, v, row.line, "child"));
      }
      return;
    case "stub":
      return row?.kind === "entry" ? run((t) => makeStub(t, row.line)) : undefined;
    case "separator":
      return run((t) => (row ? separatorBelow(row, t) : appendSeparator(t)));
    case "part":
      return insertPartFlow(c, run);
    case "rename":
      return void renameRowFlow(c);
    case "move":
      return void moveToBookspaceFlow(c);
    case "remove":
      if (row) run((t) => (row.kind === "entry" ? removeEntry(t, row.line) : removeStructural(t, row.line)));
  }
}
