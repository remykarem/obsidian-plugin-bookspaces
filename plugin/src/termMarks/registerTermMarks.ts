// Wires the term marks into Obsidian: the editor extension, the reading-view post-processor, the
// events that keep the glossary index current, and the refresh when the setting or glossary changes.

import { MarkdownView, debounce, editorInfoField, type App, type Plugin } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { loadBooks } from "../vault/books";
import { MANIFEST_NAME } from "../vault/vaultIndex";
import { refreshMarks, termMarksExtension } from "./editorMarks";
import { ReadingSeen, markReading } from "./readingMarks";
import { openTerm } from "./openTerm";
import { termSourceFor, type BookTerms, type TermSource } from "./termSource";
import { termMarksFor } from "./termMarksSettings";

export const REFRESH_DELAY_MS = 300;

interface HasCm {
  cm?: EditorView;
}

/** Make every open page redraw its marks: editors get an effect, reading views re-render. */
export function refreshAllPages(app: App): void {
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) continue;
    if (view.getMode() === "preview") view.previewMode?.rerender(true);
    else if ((view.editor as unknown as HasCm).cm) (view.editor as unknown as HasCm).cm!.dispatch({ effects: refreshMarks.of(null) });
    else app.workspace.updateOptions();
  }
}

/** The path of the file an editor shows. */
const pathOf = (view: EditorView): string | undefined => view.state.field(editorInfoField, false)?.file?.path;

export function registerTermMarks(plugin: Plugin): TermSource {
  const { app } = plugin;
  const source = termSourceFor(app);
  const open = (terms: BookTerms, key: string, path: string) => void openTerm(app, terms, key, path);
  const seen = new ReadingSeen();
  const refresh = debounce(() => {
    seen.clear();
    refreshAllPages(app);
  }, REFRESH_DELAY_MS, true);
  plugin.registerEditorExtension(
    termMarksExtension({
      termsFor: (view) => {
        const path = pathOf(view);
        return path ? source.forPath(path) : null;
      },
      open,
      pathFor: (view) => pathOf(view) ?? "",
    }),
  );
  plugin.registerMarkdownPostProcessor((el, ctx) =>
    markReading(el, source.forPath(ctx.sourcePath), open, { path: ctx.sourcePath, line: ctx.getSectionInfo?.(el)?.lineStart ?? Infinity, seen }),
  );
  plugin.register(source.subscribe(refresh));
  plugin.register(termMarksFor(app).subscribe(refresh));
  registerVaultEvents(plugin, source, refresh, seen);
  app.workspace.onLayoutReady(() => void loadBooks(app).then(refresh));
  return source;
}

function registerVaultEvents(plugin: Plugin, source: TermSource, refresh: () => void, seen: ReadingSeen): void {
  const { vault } = plugin.app;
  const reloadBooks = (f: { name: string }) => f.name === MANIFEST_NAME && void loadBooks(plugin.app).then(refresh);
  plugin.registerEvent(vault.on("create", (f) => source.fileEvent("create", f)));
  plugin.registerEvent(vault.on("delete", (f) => source.fileEvent("delete", f)));
  plugin.registerEvent(vault.on("rename", (f, old) => source.fileEvent("rename", f, old)));
  plugin.registerEvent(
    vault.on("modify", (f) => {
      source.fileEvent("modify", f);
      seen.clear(f.path);
      reloadBooks(f);
    }),
  );
}
