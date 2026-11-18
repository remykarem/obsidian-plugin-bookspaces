// Obsidian-facing helpers for edit mode: guarded atomic writes, small dialogs, page creation.
// Facade: the implementations live in edits/guardedWrite.ts, panel/menus/dialogs.ts and bookCreation/pageCreation.ts.

export { describeAt, applyEdit } from "./guardedWrite";
export type { Expect } from "./guardedWrite";
export { promptText, pickFile, pickTarget, placeTargets } from "../panel/menus/dialogs";
export type { PlaceTarget } from "../panel/menus/dialogs";
export { linkTo, createPageForStub } from "../bookCreation/pageCreation";
export { createPageForMissing } from "../bookCreation/missingPage";
