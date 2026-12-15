// Pure text-edit layer for BOOKSPACE.md (see SPEC.md sections 3, 4, 6).
// Facade: the implementation lives in ./editOps (doc model, locate, indentation, move,
// padding, add, link, remove, structural). Every function takes the full file text and returns
// the new text plus the affected 0-based line, or null when the edit is a no-op or invalid.
//
// Write-safety conventions: only the lines that must change are touched; the file's own line
// ending (CRLF if any CRLF is present) and trailing newline are preserved; the indent unit is
// inferred from the first nested item (default two spaces).

export type { EditResult } from "./editOps/doc";
export { moveUp, moveDown, indent, outdent } from "./editOps/move";
export { addEntry, addSiblingsAfter, placeEntry, type AddWhere } from "./editOps/add";
export { makeStub, linkEntry } from "./editOps/link";
export { removeEntry, removeStructural } from "./editOps/remove";
export { renamePart, renameStub } from "./editOps/rename";
export {
  insertSeparator,
  insertPart,
  insertSeparatorBelow,
  insertPartBelow,
  appendSeparator,
  appendPart,
} from "./editOps/structural";
export {
  insertSeparatorBelowPart,
  insertSeparatorBelowSeparator,
  insertPartBelowPart,
  insertPartBelowSeparator,
  addEntryBelowSeparator,
} from "./editOps/structuralBelow";
export { moveEntryTo, insertEntryAt, type DropTarget } from "./editOps/relocate";
export { moveSeparatorTo, moveSeparatorUp, moveSeparatorDown, type SepTarget } from "./editOps/separator";
export { movePartTo, movePartUp, movePartDown, type PartTarget } from "./editOps/part";
