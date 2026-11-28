import { insertPart, insertSeparator, makeStub } from "../../edits/edits";
import type { EntryRow } from "../rowRenderer";

export type EntryActionId = "child" | "below" | "stub" | "separator" | "part" | "remove";

export interface EntryAction {
  id: EntryActionId;
  /** The right-click menu label, also the toolbar tooltip. */
  label: string;
  enabled: boolean;
}

/** Labels shared by the entry menu and the entry action toolbar, in toolbar order. */
export const ENTRY_ACTION_LABELS: Record<EntryActionId, string> = {
  child: "Add child entry…",
  below: "Add entry below…",
  stub: "Make stub",
  separator: "Insert separator above",
  part: "Insert part above…",
  remove: "Remove from Bookspace",
};

export const ENTRY_ACTION_IDS = Object.keys(ENTRY_ACTION_LABELS) as EntryActionId[];

/**
 * Which of the shared entry actions apply to this entry row of this BOOKSPACE.md text.
 * The right-click menu and the toolbar both read this, so they cannot disagree.
 */
export function entryActions(row: EntryRow, text: string): EntryAction[] {
  const line = row.line;
  const enabled: Record<EntryActionId, boolean> = {
    child: true,
    below: true,
    stub: row.stub !== "draft" && !!makeStub(text, line),
    separator: !!insertSeparator(text, line),
    part: !!insertPart(text, "x", line),
    remove: true,
  };
  return ENTRY_ACTION_IDS.map((id) => ({ id, label: ENTRY_ACTION_LABELS[id], enabled: enabled[id] }));
}

export function entryAction(row: EntryRow, text: string, id: EntryActionId): EntryAction {
  return entryActions(row, text).find((a) => a.id === id)!;
}
