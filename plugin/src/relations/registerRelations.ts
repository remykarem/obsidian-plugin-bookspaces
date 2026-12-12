// Wires Relations into Obsidian: the view (right sidebar), the commands, the editor and reading-view following, and the events
// that keep the model current. Nothing is scanned here: the model starts a book's scan the first time the view asks for it.

import { MarkdownView, Notice, editorInfoField, type Plugin } from "obsidian";
import { loadBooks } from "../vault/books";
import { MANIFEST_NAME } from "../vault/vaultIndex";
import { loadLastRoot } from "../vault/deviceState";
import { followTerm, type TermKey } from "../core/relations";
import type { TermList } from "../core/relatedTerms";
import { relationsCursorExtension } from "./relationsCursor";
import { rootOfPath, termAtEditor, termAtLine, termOfMark } from "./relationsFollow";
import { defaultScheduler, type Scheduler } from "./relationsIndex";
import { RelationsModel } from "./relationsModel";
import { RelationsView, VIEW_TYPE_RELATIONS, relationsViews } from "./relationsView";

export function registerRelations(plugin: Plugin, schedule: Scheduler = defaultScheduler): RelationsModel {
  const { app } = plugin;
  const model = new RelationsModel(app, schedule);
  plugin.registerView(VIEW_TYPE_RELATIONS, (leaf) => new RelationsView(leaf, model));

  /** Point every open Relations view at the term `pick` finds for the book owning `path`; with no view open nothing happens (so nothing is scanned either). */
  const follow = (path: string | undefined, pick: (list: TermList | null) => TermKey | null): void => {
    const views = relationsViews(app.workspace);
    const root = rootOfPath(app, path);
    if (!views.length || root === null) return;
    const found = pick(model.termList(root));
    for (const v of views) {
      const next = v.rlRoot === root ? followTerm(v.rlTerm, found) : found; // a cursor on no term keeps the last term
      if (v.rlRoot !== root || next !== v.rlTerm) v.rlShow(root, next);
    }
  };

  // The cursor of the editing views (Live Preview and Source).
  const cursor = relationsCursorExtension({
    pathFor: (state) => state.field(editorInfoField, false)?.file?.path,
    wanted: () => relationsViews(app.workspace).length > 0,
    onCursor: (path, line, ch) => follow(path, (list) => termAtLine(line, ch, list)),
  });
  plugin.registerEditorExtension(cursor.extension);
  plugin.register(() => cursor.cancel());

  // A click on an underlined term (reading view, and the marks of Live Preview).
  plugin.registerDomEvent(document, "click", (e: MouseEvent) => {
    if (!(e.target instanceof Element) || !e.target.closest(".bookspaces-term") || !relationsViews(app.workspace).length) return;
    follow(app.workspace.getActiveFile()?.path, (list) => termOfMark(e.target, list));
  });

  plugin.addCommand({ id: "show-relations", name: "Show Relations", callback: () => void reveal(plugin, null) });
  plugin.addCommand({
    id: "show-relations-at-cursor",
    name: "Show relations of the term at the cursor",
    callback: () => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      const root = rootOfPath(app, view?.file?.path);
      if (!view || root === null) return void new Notice("Open a page of a Bookspace first.");
      const term = termAtEditor(view.editor, model.termList(root));
      if (!term) return void new Notice("The cursor is not on a term of this Bookspace.");
      void reveal(plugin, { root, term });
    },
  });

  const { workspace, vault, metadataCache } = app;
  plugin.registerEvent(vault.on("create", (f) => model.fileEvent("create", f)));
  plugin.registerEvent(vault.on("delete", (f) => model.fileEvent("delete", f)));
  plugin.registerEvent(vault.on("rename", (f, old) => model.fileEvent("rename", f, old)));
  plugin.registerEvent(
    vault.on("modify", (f) => {
      model.fileEvent("modify", f);
      if (f.name === MANIFEST_NAME) void loadBooks(app).then(() => model.booksChanged());
    }),
  );
  plugin.registerEvent(metadataCache.on("changed", () => model.pokeSoon())); // a title change reaches the hover text
  workspace.onLayoutReady(() => {
    void loadBooks(app).then(() => model.booksChanged());
    // Put the tab in the right sidebar (the right drawer on a phone) without opening it, like the Bookspaces panel on the left.
    if (!workspace.getLeavesOfType(VIEW_TYPE_RELATIONS).length) void workspace.getRightLeaf(false)?.setViewState({ type: VIEW_TYPE_RELATIONS });
  });
  plugin.register(() => model.dispose());
  return model;
}

/** Open (or reveal) the Relations view in the right sidebar (the right drawer on a phone); with `at`, point it there. */
async function reveal(plugin: Plugin, at: { root: string; term: string } | null): Promise<void> {
  const { workspace } = plugin.app;
  let leaf = workspace.getLeavesOfType(VIEW_TYPE_RELATIONS)[0];
  if (!leaf) {
    const created = workspace.getRightLeaf(false);
    if (!created) return;
    await created.setViewState({ type: VIEW_TYPE_RELATIONS, active: true });
    leaf = created;
  }
  await workspace.revealLeaf(leaf);
  const view = leaf.view;
  if (!(view instanceof RelationsView)) return;
  if (at) view.rlShow(at.root, at.term);
  else if (view.rlRoot === null) {
    const root = rootOfPath(plugin.app, workspace.getActiveFile()?.path) ?? loadLastRoot(plugin.app);
    if (root !== null) view.rlShow(root, null);
  }
}
