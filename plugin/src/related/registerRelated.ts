// Wires Related pages into Obsidian: the editor extension, the reading-view mounts, and the events that keep the
// model current. Nothing is scanned here: the model starts a book's scan the first time one of its pages is shown.

import { MarkdownView, editorInfoField, type Plugin } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { loadBooks } from "../vault/books";
import { MANIFEST_NAME } from "../vault/vaultIndex";
import { defaultScheduler, type Scheduler } from "./relatedCounts";
import { refreshRelated, relatedEditorExtension } from "./relatedEditor";
import { RelatedModel } from "./relatedModel";
import { ReadingMounts } from "./relatedReading";
import { RelatedUi } from "./relatedUi";

interface HasCm {
  cm?: EditorView;
}

/** Make every editing view look again. */
function refreshEditors(plugin: Plugin): void {
  for (const leaf of plugin.app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view;
    const cm = view instanceof MarkdownView ? (view.editor as unknown as HasCm | undefined)?.cm : undefined;
    cm?.dispatch({ effects: refreshRelated.of(null) });
  }
}

export function registerRelated(plugin: Plugin, schedule: Scheduler = defaultScheduler): RelatedModel {
  const { app } = plugin;
  const model = new RelatedModel(app, schedule);
  const ui = new RelatedUi(app, model);
  const reading = new ReadingMounts(app, ui, schedule);
  plugin.registerEditorExtension(
    relatedEditorExtension({ ui, pathFor: (state) => state.field(editorInfoField, false)?.file?.path }),
  );
  plugin.register(
    model.subscribe(() => {
      queueMicrotask(() => refreshEditors(plugin)); // never inside a CodeMirror update, which may be what asked the model
      reading.sync();
    }),
  );
  const { workspace, vault, metadataCache } = app;
  plugin.registerEvent(workspace.on("layout-change", () => reading.syncSoon()));
  plugin.registerEvent(workspace.on("active-leaf-change", () => reading.syncSoon()));
  plugin.registerEvent(workspace.on("file-open", () => reading.syncSoon()));
  plugin.registerEvent(vault.on("create", (f) => model.fileEvent("create", f)));
  plugin.registerEvent(vault.on("delete", (f) => model.fileEvent("delete", f)));
  plugin.registerEvent(vault.on("rename", (f, old) => model.fileEvent("rename", f, old)));
  plugin.registerEvent(
    vault.on("modify", (f) => {
      model.fileEvent("modify", f);
      if (f.name === MANIFEST_NAME) void loadBooks(app).then(() => model.booksChanged());
    }),
  );
  plugin.registerEvent(metadataCache.on("changed", () => model.pokeSoon()));
  plugin.registerEvent(metadataCache.on("resolved", () => model.pokeSoon()));
  workspace.onLayoutReady(() => void loadBooks(app).then(() => (model.booksChanged(), reading.syncSoon())));
  plugin.register(() => {
    reading.dispose();
    model.dispose();
  });
  return model;
}
