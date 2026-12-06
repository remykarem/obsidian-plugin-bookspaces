// The "Add concept…" command: the dialog, starting with the book of the page being read.

import { Notice, type Plugin } from "obsidian";
import { loadBooks } from "../vault/books";
import { defaultRoot, openConceptDialog } from "./conceptsModal";

export function registerConceptsCommand(plugin: Plugin): void {
  plugin.addCommand({
    id: "add-concept",
    name: "Add concept…",
    callback: () => void addConcept(plugin),
  });
}

async function addConcept(plugin: Plugin): Promise<void> {
  const { app } = plugin;
  const books = await loadBooks(app);
  if (!books.length) {
    new Notice("There is no bookspace yet. Make a folder a bookspace first.");
    return;
  }
  openConceptDialog(app, books, { root: defaultRoot(books, app.workspace.getActiveFile()?.path ?? null) });
}
