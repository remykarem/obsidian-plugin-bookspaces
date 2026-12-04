import { makeStub } from "../../edits/edits";
import type { CurrentRow } from "../selection";
import { partBelow, separatorBelow } from "./rowEdits";

export type EntryActionId = "create" | "below" | "child" | "stub" | "separator" | "part" | "remove";

export interface EntryAction {
  id: EntryActionId;
  /** The right-click menu label, also the toolbar tooltip. */
  label: string;
  enabled: boolean;
}

/** Labels shared by the entry menu and the entry action toolbar, in toolbar order. */
export const ENTRY_ACTION_LABELS: Record<EntryActionId, string> = {
  create: "Create page",
  below: "Add stub below…",
  child: "Add child stub…",
  stub: "Make stub",
  separator: "Insert separator below",
  part: "Insert part below…",
  remove: "Remove from Bookspace",
};

/**
 * One fixed Lucide icon per action. Each id exists in the Lucide set Obsidian bundles on desktop
 * and mobile (minAppVersion 1.8.7 and later); nothing is guessed or substituted per device.
 */
export const ENTRY_ACTION_ICONS: Record<EntryActionId, string> = {
  create: "file-plus",
  below: "plus",
  child: "corner-down-right",
  stub: "square-dashed",
  separator: "separator-horizontal",
  part: "heading",
  remove: "trash-2",
};

export const ENTRY_ACTION_IDS = Object.keys(ENTRY_ACTION_LABELS) as EntryActionId[];

/** The Remove label for a Part heading or a separator (a page or stub keeps the default). */
const REMOVE_LABEL = { part: "Remove heading", separator: "Remove separator" } as const;

/**
 * Create page, Add stub below, Insert separator and Insert part also work with no current row (at the end of the book).
 * A Part or separator takes no child and cannot be made a stub; a separator takes no separator below it.
 */
function enabledFor(row: CurrentRow | null, text: string): Record<EntryActionId, boolean> {
  if (!row) {
    return { create: true, below: true, child: false, stub: false, separator: true, part: true, remove: false };
  }
  const entry = row.kind === "entry";
  return {
    create: true,
    below: true,
    child: entry,
    stub: row.kind === "entry" && row.stub !== "draft" && !!makeStub(text, row.line),
    separator: !!separatorBelow(row, text),
    part: !!partBelow(row, "x", text),
    remove: true,
  };
}

const labelFor = (id: EntryActionId, row: CurrentRow | null): string =>
  id === "remove" && row && row.kind !== "entry" ? REMOVE_LABEL[row.kind] : ENTRY_ACTION_LABELS[id];

/**
 * Which of the shared actions apply, for the current row (a page, stub, Part heading or separator) of this
 * BOOKSPACE.md text, or null when there is none. A read-only book disables all. The right-click menu and the
 * toolbar both read this, so they cannot disagree.
 */
export function entryActions(row: CurrentRow | null, text: string, writable = true): EntryAction[] {
  const on = enabledFor(row, text);
  return ENTRY_ACTION_IDS.map((id) => ({ id, label: labelFor(id, row), enabled: writable && on[id] }));
}

export function entryAction(row: CurrentRow, text: string, id: EntryActionId): EntryAction {
  return entryActions(row, text).find((a) => a.id === id)!;
}
