// "Import glossary from…": a checklist of the other books; saving writes the chosen book folders to this book's frontmatter.

import { Modal, type App } from "obsidian";
import { normalizeRoot } from "../../core/importGlossary";
import { bookLabel, type LoadedBook } from "../../vault/books";

export interface ImportChoice {
  root: string;
  title: string;
  checked: boolean;
}

/** The other books, in the order the library lists them, each checked when `current` lists it. A book is never offered for itself. */
export function importChoices(app: App, books: LoadedBook[], self: LoadedBook, current: readonly string[]): ImportChoice[] {
  const on = new Set(current.map(normalizeRoot));
  return books
    .filter((b) => b.root !== self.root)
    .map((b) => ({ root: b.root, title: bookLabel(app, b), checked: on.has(b.root) }));
}

export class ImportGlossaryModal extends Modal {
  // Field names avoid Modal members (`app`, `scope`, ...).
  private igChoices: ImportChoice[];

  constructor(app: App, selfTitle: string, choices: ImportChoice[], private igSave: (roots: string[]) => void) {
    super(app);
    this.igChoices = choices.map((c) => ({ ...c }));
    this.titleEl.setText(`Import glossary into ${selfTitle}`);
  }

  onOpen(): void {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-import-modal");
    el.createDiv({
      cls: "bookspaces-import-note",
      text: "Terms of the books you tick are underlined in every page of this book and listed in its Page glossary and Glossary. Only a book's own terms are imported, not the ones it imports.",
    });
    if (!this.igChoices.length) el.createDiv({ cls: "bookspaces-hint", text: "There are no other books in this vault." });
    for (const c of this.igChoices) {
      const row = el.createEl("label", { cls: "bookspaces-import-row" });
      const box = row.createEl("input", { type: "checkbox" });
      box.checked = c.checked;
      box.addEventListener("change", () => (c.checked = box.checked));
      row.createSpan({ cls: "bookspaces-import-row-title", text: c.title });
    }
    const bar = el.createDiv({ cls: "bookspaces-import-buttons" });
    bar.createEl("button", { cls: "bookspaces-import-btn", text: "Cancel" }).addEventListener("click", () => this.close());
    const save = bar.createEl("button", { cls: "bookspaces-import-btn mod-cta", text: "Save" });
    save.addEventListener("click", () => {
      this.igSave(this.igChoices.filter((c) => c.checked).map((c) => c.root));
      this.close();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
