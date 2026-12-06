// What "Create page" on a concept needs from the panel side: the place picker, the confirm step, and the stub-and-page creation.
// Injected into the Concepts view from main.ts so concepts/ never imports panel/.

import type { App } from "obsidian";
import type { ConceptPageDeps } from "../concepts";
import { placeEntry } from "../edits/edits";
import { applyEdit } from "../edits/guardedWrite";
import { confirmDialog, pickTarget } from "../panel/menus/dialogs";
import { makeDisplayTitle } from "../vault/vaultIndex";
import { dropStub } from "./createPageBelow";
import { createPageForStub } from "./pageCreation";

export function conceptPageDeps(app: App): ConceptPageDeps {
  return {
    confirm: (heading, message, action) => confirmDialog(app, heading, message, action),
    pickPlace: (loaded, text) => pickTarget(app, loaded.book, text, undefined, makeDisplayTitle(app, loaded.manifest), "Place new page under…"),
    async createStubPage(loaded, place, title) {
      const { manifest, root } = loaded;
      const expect = place.line === null ? null : { type: place.type!, title: place.title, raw: place.raw };
      // The same placement as "Place under…": a page's child, the end of a part, the end of the book.
      const added = await applyEdit(app, manifest, place.line, expect, (t) => placeEntry(t, title, title, place.line, "last"));
      if (!added) return null;
      const file = await createPageForStub(app, manifest, root, { line: added.line, title }, { ask: false, folder: place.line === null ? root : undefined });
      if (!file) await dropStub(app, manifest, added.line, title);
      return file;
    },
  };
}
