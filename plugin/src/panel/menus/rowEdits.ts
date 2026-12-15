// Which edit "below" means for each kind of current row: a page or stub, a Part heading, a separator.
import {
  addEntry,
  addEntryBelowSeparator,
  insertPartBelow,
  insertPartBelowPart,
  insertPartBelowSeparator,
  insertSeparatorBelow,
  insertSeparatorBelowPart,
  insertSeparatorBelowSeparator,
  type EditResult,
} from "../../edits/edits";
import type { CurrentRow } from "../selection";

/** `---` below the row: after an entry's top-level subtree, a part's whole scope, or right after a separator. */
export function separatorBelow(row: CurrentRow, text: string): EditResult | null {
  if (row.kind === "entry") return insertSeparatorBelow(text, row.line);
  return row.kind === "part" ? insertSeparatorBelowPart(text, row.line) : insertSeparatorBelowSeparator(text, row.line);
}

/** `# Title` below the row (after the entry's subtree, the part's whole scope, or right after the separator). */
export function partBelow(row: CurrentRow, title: string, text: string): EditResult | null {
  if (row.kind === "entry") return insertPartBelow(text, title, row.line);
  return row.kind === "part" ? insertPartBelowPart(text, title, row.line) : insertPartBelowSeparator(text, title, row.line);
}

/** A plain stub below the row: after an entry, first under a part's heading, first after a separator. */
export function stubBelow(row: CurrentRow, title: string, text: string): EditResult | null {
  if (row.kind === "entry") return addEntry(text, title, row.line, "sibling-after");
  return row.kind === "part" ? addEntry(text, title, row.line, "child") : addEntryBelowSeparator(text, title, row.line);
}
