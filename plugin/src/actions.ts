// Obsidian-facing helpers for edit mode: guarded atomic writes, small dialogs, page creation.
// Facade: the implementations live in guardedWrite.ts, dialogs.ts and pageCreation.ts.

export { describeAt, applyEdit } from "./guardedWrite";
export type { Expect } from "./guardedWrite";
export { promptText, pickFile, pickTarget, placeTargets } from "./dialogs";
export type { PlaceTarget } from "./dialogs";
export { linkTo, createPageForStub } from "./pageCreation";
export { createPageForMissing } from "./missingPage";
