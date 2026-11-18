// What a drop (or "Move to…") actually does to BOOKSPACE.md: guarded, atomic edits.

import { TFile, type App } from "obsidian";
import { insertEntryAt, moveEntryTo, movePartTo, moveSeparatorTo, type DropTarget, type SepTarget } from "../edits/edits";
import type { DropInfo, DragSource, Zone } from "./gestures/dragDrop";
import { Notice } from "obsidian";
import { applyEdit, describeAt, matchesExpect, type Expect } from "../edits/guardedWrite";
import { referencedPaths } from "../core/model";
import { linkTo } from "../bookCreation/pageCreation";
import { parseBookspace } from "../core/parser";
import { makeResolver } from "../vault/vaultIndex";

/** Where to put something, plus how the target looked when it was chosen so a stale target is refused. */
export interface Placement {
  target: DropTarget;
  ref?: Expect;
}

export const END: Placement = { target: { where: "end" } };

export function placementFor(zone: Zone, info: DropInfo): Placement {
  return {
    target: { where: zone, line: info.line },
    ref: { type: info.kind, title: info.title, raw: info.raw },
  };
}

function targetStillThere(text: string, p: Placement): boolean {
  if (p.target.where === "end" || !p.ref) return true;
  return matchesExpect(describeAt(text, p.target.line), p.ref);
}

/** Move an entry (with its subtree). Refused, with a notice, if the source or target moved meanwhile. */
export function moveEntryGuarded(
  app: App,
  manifest: TFile,
  from: { line: number; title: string; raw?: string },
  p: Placement,
) {
  const expect: Expect = { type: "entry", title: from.title, raw: from.raw };
  return applyEdit(app, manifest, from.line, expect, (t) =>
    targetStillThere(t, p) ? moveEntryTo(t, from.line, p.target) : null,
  );
}

/** Move a `---` row. Refused, with a notice, if it or the target row changed meanwhile. */
function moveSeparatorGuarded(app: App, manifest: TFile, from: { line: number; raw?: string }, p: Placement) {
  const expect: Expect = { type: "separator", raw: from.raw };
  const t = p.target;
  // Only before/after/end make sense for a separator; a "child" drop is refused by canDropOn.
  const target: SepTarget | null = t.where === "child" ? null : t.where === "end" ? t : { where: t.where, line: t.line };
  return applyEdit(app, manifest, from.line, expect, (text) =>
    target && targetStillThere(text, p) ? moveSeparatorTo(text, from.line, target) : null,
  );
}

/** Move a whole part (heading and its block) before another part, or to the end of the book. */
function movePartGuarded(app: App, manifest: TFile, from: { line: number; title: string; raw?: string }, p: Placement) {
  const expect: Expect = { type: "part", title: from.title, raw: from.raw };
  const t = p.target;
  const target = t.where === "end" ? t : t.where === "before" ? { where: "before" as const, line: t.line } : null;
  return applyEdit(app, manifest, from.line, expect, (text) =>
    target && targetStillThere(text, p) ? movePartTo(text, from.line, target) : null,
  );
}

/** Add an Unsorted page to the nav at a chosen position. */
function insertPageGuarded(app: App, manifest: TFile, file: TFile, title: string, p: Placement) {
  const line = p.target.where === "end" ? null : p.target.line;
  const link = linkTo(app, file, manifest, title);
  return applyEdit(app, manifest, line, p.ref ?? null, (t) => insertEntryAt(t, link, title, p.target));
}

/** Carry out a drop of `source` at `placement`. */
export async function performDrop(
  app: App,
  manifest: TFile,
  source: DragSource,
  placement: Placement,
): Promise<void> {
  if (source.kind === "part") {
    await movePartGuarded(app, manifest, source, placement);
    return;
  }
  if (source.kind === "separator") {
    await moveSeparatorGuarded(app, manifest, source, placement);
    return;
  }
  if (source.kind === "entry") {
    await moveEntryGuarded(app, manifest, source, placement);
    return;
  }
  const file = app.vault.getAbstractFileByPath(source.path);
  if (!(file instanceof TFile)) return;
  // The panel may be out of date: don't add a page that has since been listed (a duplicate entry).
  const listed = referencedPaths(parseBookspace(await app.vault.read(manifest)), makeResolver(app, manifest));
  if (listed.has(file.path)) {
    new Notice(`"${source.title}" is already in the bookspace.`);
    return;
  }
  await insertPageGuarded(app, manifest, file, source.title, placement);
}
