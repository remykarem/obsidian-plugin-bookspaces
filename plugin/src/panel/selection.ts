// The selection: a Part heading, a separator or a stub the user tapped, so the action toolbar can act on it.
import type { Row } from "../core/model";
import { describeAt, matchesExpect, type Expect } from "../edits/guardedWrite";

/** A row the toolbar and menus act on: a page or stub, a Part heading or a separator. */
export type CurrentRow = Row;
export type RowKind = "page" | "stub" | "part" | "separator";

/** A stub row has no page or link to open (a plain stub, or a link whose page is missing). */
export const isStubRow = (r: Extract<Row, { kind: "entry" }>): boolean => !r.path && !r.href;

export function rowKind(r: CurrentRow): RowKind {
  if (r.kind === "entry") return isStubRow(r) ? "stub" : "page";
  return r.kind;
}

/** What was tapped: its line and what was there, so a changed manifest drops it (like the edit guards). */
export interface Selection {
  line: number;
  expect: Expect;
}

/** What the edit guards expect at the row's line: its kind, title (not a separator's) and exact text. */
export function expectOf(row: CurrentRow, text: string): Expect {
  const raw = text.split(/\r?\n/)[row.line];
  return row.kind === "separator" ? { type: "separator", raw } : { type: row.kind, title: row.title, raw };
}

/** The selection for a tapped row, or null for a page (a tap on a page opens it). `text` is the manifest the row was drawn from. */
export const selectionFor = (row: CurrentRow, text: string): Selection | null =>
  rowKind(row) === "page" ? null : { line: row.line, expect: expectOf(row, text) };

/** Does this line of the manifest still hold what was selected? */
export const selectionHolds = (text: string, sel: Selection): boolean =>
  matchesExpect(describeAt(text, sel.line), sel.expect);

/** Does the drawn row sit on the selected line (and is of the selected kind)? */
export const isSelected = (sel: Selection | null, row: CurrentRow): boolean =>
  !!sel && sel.line === row.line && sel.expect.type === row.kind;
