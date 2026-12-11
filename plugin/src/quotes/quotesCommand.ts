// "Add quote…", "Add selection to Quotes" and the editor's right-click item: the dialog, on the Bookspace of the page being read.

import { Notice, type App, type Editor, type Plugin } from "obsidian";
import { defaultRoot, loadBooks } from "../vault/books";
import { loadLastRoot } from "../vault/deviceState";
import { openQuoteDialog } from "./quotesModal";

export const SELECTION_TITLE = "Add selection to Quotes";

/** Open the dialog (with `text` in the Quote field) on the Bookspace of the active page, else the last one shown, else the only one. */
export async function addQuoteDialog(app: App, text = ""): Promise<void> {
  const books = (await loadBooks(app)).filter((b) => b.book.options.quotes);
  if (!books.length) {
    new Notice("There is no Bookspace with Quotes turned on yet.");
    return;
  }
  let root = defaultRoot(books, app.workspace.getActiveFile()?.path ?? null);
  if (root === null) {
    const last = loadLastRoot(app);
    if (last !== null && books.some((b) => b.root === last)) root = last;
  }
  openQuoteDialog(app, books, { root, text });
}

const selectionOf = (editor: Editor): string => {
  const s = editor.getSelection();
  return s.trim() ? s : "";
};

export function registerQuotesCommands(plugin: Plugin): void {
  const { app } = plugin;
  plugin.addCommand({ id: "add-quote", name: "Add quote…", callback: () => void addQuoteDialog(app) });
  plugin.addCommand({
    id: "add-selection-to-quotes",
    name: SELECTION_TITLE,
    editorCheckCallback: (checking, editor) => {
      const s = selectionOf(editor);
      if (!s) return false;
      if (!checking) void addQuoteDialog(app, s);
      return true;
    },
  });
  plugin.registerEvent(
    app.workspace.on("editor-menu", (menu, editor) => {
      const s = selectionOf(editor);
      if (s) menu.addItem((i) => i.setTitle(SELECTION_TITLE).setIcon("quote").onClick(() => void addQuoteDialog(app, s)));
    }),
  );
}
