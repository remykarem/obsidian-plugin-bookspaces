import { insertPartBelow, insertSeparatorBelow, makeStub } from "../../edits/edits";
import type { EntryRow } from "../rowRenderer";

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

/** Create page, Add entry below, Insert separator and Insert part also work with no current entry (at the end of the book). */
function enabledFor(row: EntryRow | null, text: string): Record<EntryActionId, boolean> {
  if (!row) {
    return { create: true, below: true, child: false, stub: false, separator: true, part: true, remove: false };
  }
  const line = row.line;
  return {
    create: true,
    below: true,
    child: true,
    stub: row.stub !== "draft" && !!makeStub(text, line),
    separator: !!insertSeparatorBelow(text, line),
    part: !!insertPartBelow(text, "x", line),
    remove: true,
  };
}

/**
 * Which of the shared actions apply, for the entry row of this BOOKSPACE.md text (or null when
 * there is no current entry). A read-only book disables all. The right-click menu and the
 * toolbar both read this, so they cannot disagree.
 */
export function entryActions(row: EntryRow | null, text: string, writable = true): EntryAction[] {
  const on = enabledFor(row, text);
  return ENTRY_ACTION_IDS.map((id) => ({ id, label: ENTRY_ACTION_LABELS[id], enabled: writable && on[id] }));
}

export function entryAction(row: EntryRow, text: string, id: EntryActionId): EntryAction {
  return entryActions(row, text).find((a) => a.id === id)!;
}
