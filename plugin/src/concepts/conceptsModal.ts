// The Add concept / Edit concept dialog, and the delete confirmation. Plain controls with 44 px targets on a phone; nothing needs hover.

import { Modal, type App } from "obsidian";
import { bookLabel, writableBook, type LoadedBook } from "../vault/books";
import { cleanDefinition, cleanTerm, findConcept, parseConcepts, type Concept } from "../core/concepts";
import { CONCEPTS_NAME } from "../core/manifestName";
import { addConceptTo, editConceptIn, deleteConceptIn, readConceptsText } from "./conceptsIo";

export interface ConceptDialog {
  /** The book chosen to start with; null shows "Choose a bookspace". */
  root: string | null;
  /** The book cannot be changed (the dialog was opened from a book's page, or edits one of its concepts). */
  fixed?: boolean;
  /** Edit this concept instead of adding one. */
  edit?: Concept;
  /** Start with this term and definition (still editable); used by "Add to concepts" on a page. */
  term?: string;
  definition?: string;
}

/** The book to start with: the one that owns the active page, else the only book, else none (the dropdown asks). */
export function defaultRoot(books: LoadedBook[], active: string | null): string | null {
  const owner = active === null ? null : books.filter((b) => b.root === "" || active.startsWith(b.root + "/")).sort((a, b) => b.root.length - a.root.length)[0];
  if (owner) return owner.root;
  return books.length === 1 ? books[0].root : null;
}

/** Books by name, for the dropdown. */
export const byName = (app: App, books: LoadedBook[]): LoadedBook[] =>
  [...books].sort((a, b) => bookLabel(app, a).localeCompare(bookLabel(app, b)) || a.root.localeCompare(b.root));

// Every own member is prefixed `cm`: Obsidian's Modal has members (open, close, scope, app, ...) that a clash would break.
class ConceptModal extends Modal {
  private cmTerm!: HTMLInputElement;
  private cmDef!: HTMLTextAreaElement;
  private cmSelect!: HTMLSelectElement;
  private cmWarn!: HTMLElement;
  private cmSubmit!: HTMLButtonElement;
  /** The duplicate warning was shown and the writer pressed the button once: the next press adds anyway. */
  private cmAck = false;
  private cmBusy = false;
  private cmSeq = 0;

  constructor(app: App, private cmBooks: LoadedBook[], private cmInit: ConceptDialog, private cmDone: () => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, cmInit: init } = this;
    contentEl.addClass("bookspaces-concepts-modal");
    this.titleEl.setText(init.edit ? "Edit concept" : "Add concept");

    const termBox = contentEl.createDiv({ cls: "bookspaces-concepts-field" });
    termBox.createEl("label", { cls: "bookspaces-concepts-label", text: "Term" });
    this.cmTerm = termBox.createEl("input", { cls: "bookspaces-concepts-input", type: "text" });
    this.cmTerm.value = init.edit?.term ?? init.term ?? "";
    this.cmTerm.setAttribute("placeholder", "The term");
    this.cmTerm.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      if (this.cmValid()) void this.cmGo();
    });

    const defBox = contentEl.createDiv({ cls: "bookspaces-concepts-field" });
    defBox.createEl("label", { cls: "bookspaces-concepts-label", text: "Definition (optional)" });
    this.cmDef = defBox.createEl("textarea", { cls: "bookspaces-concepts-textarea" });
    this.cmDef.rows = 4;
    this.cmDef.value = init.edit?.definition ?? init.definition ?? "";
    this.cmDef.setAttribute("placeholder", "What it means. Leave empty to define it later.");

    const bookBox = contentEl.createDiv({ cls: "bookspaces-concepts-field" });
    bookBox.createEl("label", { cls: "bookspaces-concepts-label", text: "Bookspace" });
    this.cmSelect = bookBox.createEl("select", { cls: "bookspaces-concepts-select" });
    const ph = this.cmSelect.createEl("option", { text: "Choose a bookspace", value: "" });
    ph.disabled = true;
    for (const b of byName(this.app, this.cmBooks)) {
      this.cmSelect.createEl("option", { text: bookLabel(this.app, b), value: b.root });
    }
    this.cmSelect.value = init.root ?? "";
    if (this.cmSelect.value !== (init.root ?? "")) this.cmSelect.value = "";
    this.cmSelect.disabled = !!init.fixed;

    this.cmWarn = contentEl.createDiv({ cls: "bookspaces-concepts-warning is-hidden" });
    this.cmWarn.setAttribute("role", "status");

    const actions = contentEl.createDiv({ cls: "bookspaces-concepts-actions" });
    const cancel = actions.createEl("button", { cls: "bookspaces-concepts-cancel", text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    this.cmSubmit = actions.createEl("button", { cls: "bookspaces-concepts-submit mod-cta", text: this.cmLabel() });
    this.cmSubmit.addEventListener("click", () => void this.cmGo());

    const changed = () => {
      this.cmAck = false;
      this.cmRefresh();
    };
    this.cmTerm.addEventListener("input", changed);
    this.cmSelect.addEventListener("change", changed);
    this.cmRefresh();
    if (!init.edit) window.setTimeout(() => this.cmTerm.focus(), 0);
  }

  onClose(): void {
    this.cmSeq++;
    this.contentEl.empty();
  }

  private cmLabel(): string {
    const verb = this.cmInit.edit ? "Save" : "Add";
    return this.cmAck ? `${verb} anyway` : verb;
  }

  private cmValid(): boolean {
    return cleanTerm(this.cmTerm.value) !== "" && this.cmSelect.value !== "" && !this.cmBusy;
  }

  private cmBook(): LoadedBook | undefined {
    return this.cmBooks.find((b) => b.root === this.cmSelect.value);
  }

  /** Update the button, and show the duplicate warning as soon as the typed term is already in the chosen book. */
  private cmRefresh(): void {
    this.cmSubmit.disabled = !this.cmValid();
    this.cmSubmit.setText(this.cmLabel());
    const seq = ++this.cmSeq;
    const term = cleanTerm(this.cmTerm.value);
    const root = this.cmSelect.value;
    if (!term || !this.cmBook()) return this.cmShowWarning(false);
    void this.cmDuplicate(root, term).then((dup) => seq === this.cmSeq && this.cmShowWarning(dup));
  }

  private cmShowWarning(on: boolean): void {
    const b = this.cmBook();
    this.cmWarn.toggleClass("is-hidden", !on || !b);
    this.cmWarn.setText(on && b ? `Already in ${bookLabel(this.app, b)}'s concepts` : "");
  }

  /** Is the term already a concept of the book (another line than the one being edited)? */
  private async cmDuplicate(root: string, term: string): Promise<boolean> {
    const own = this.cmInit.edit?.line;
    const others = parseConcepts(await readConceptsText(this.app, root)).filter((c) => c.line !== own);
    return !!findConcept(others, term);
  }

  private async cmGo(): Promise<void> {
    if (!this.cmValid()) return;
    const root = this.cmSelect.value;
    const book = writableBook(this.cmBook());
    if (!book) return;
    const term = cleanTerm(this.cmTerm.value);
    const definition = cleanDefinition(this.cmDef.value);
    this.cmBusy = true;
    this.cmSubmit.disabled = true;
    try {
      if (!this.cmAck && (await this.cmDuplicate(root, term))) {
        this.cmAck = true; // warn first; a second press adds anyway
        this.cmShowWarning(true);
        return;
      }
      const edit = this.cmInit.edit;
      const ok = edit
        ? await editConceptIn(this.app, root, edit.line, { term: edit.term, definition: edit.definition }, term, definition)
        : await addConceptTo(this.app, root, term, definition);
      if (ok) {
        this.close();
        this.cmDone();
      }
    } finally {
      this.cmBusy = false;
      this.cmSubmit.disabled = !this.cmValid();
      this.cmSubmit.setText(this.cmLabel());
    }
  }
}

/** Open the Add concept dialog (or Edit, with `init.edit`). `done` runs after a successful write. */
export function openConceptDialog(app: App, books: LoadedBook[], init: ConceptDialog, done: () => void = () => {}): void {
  new ConceptModal(app, books, init, done).open();
}

class ConfirmDelete extends Modal {
  constructor(app: App, private cmConcept: Concept, private cmYes: () => void) {
    super(app);
  }
  onOpen(): void {
    this.contentEl.addClass("bookspaces-concepts-modal");
    this.titleEl.setText("Delete concept");
    this.contentEl.createEl("p", { cls: "bookspaces-concepts-confirm", text: `Delete "${this.cmConcept.term}" from ${CONCEPTS_NAME}?` });
    const actions = this.contentEl.createDiv({ cls: "bookspaces-concepts-actions" });
    actions.createEl("button", { cls: "bookspaces-concepts-cancel", text: "Cancel" }).addEventListener("click", () => this.close());
    const del = actions.createEl("button", { cls: "bookspaces-concepts-delete mod-warning", text: "Delete" });
    del.addEventListener("click", () => {
      this.close();
      this.cmYes();
    });
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Ask, then delete the concept's line. `done` runs after a successful delete. */
export function confirmDeleteConcept(app: App, root: string, concept: Concept, done: () => void = () => {}): void {
  new ConfirmDelete(app, concept, () => void deleteConceptIn(app, root, concept.line, { term: concept.term, definition: concept.definition }).then((ok) => ok && done())).open();
}
