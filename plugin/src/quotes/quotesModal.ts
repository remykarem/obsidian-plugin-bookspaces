// The Add quote / Edit quote dialog, and the delete confirmation. Plain controls with 44 px targets on a phone; nothing needs hover.

import { Modal, Notice, type App } from "obsidian";
import { bookLabel, byName, writableBook, type LoadedBook } from "../vault/books";
import { QUOTES_NAME } from "../core/manifestName";
import { parseTagInput, stripTags } from "../core/quoteTags";
import { cleanReference, stripQuoteMarkers, type InboxRef } from "../core/quotesInbox";
import { addInboxQuote, deleteInboxQuote, editInboxQuote } from "./quotesInboxIo";

/** An inbox quote to edit: what the dialog needs to fill itself and to find the block again. */
export interface EditableQuote extends InboxRef {
  comment: string;
  tags?: string[];
  text: string;
  reference?: string;
}

export interface QuoteDialog {
  /** The book chosen to start with; null shows "Choose a Bookspace". */
  root: string | null;
  /** The book cannot be changed (the dialog was opened for one book, or edits one of its quotes): no selector is shown. */
  fixed?: boolean;
  /** Edit this inbox quote instead of adding one. */
  edit?: EditableQuote;
  /** Start with this quote text (still editable); used by "Add selection to Quotes". */
  text?: string;
}

// Every own member is prefixed `qm`: Obsidian's Modal has members (open, close, scope, app, ...) that a clash would break.
class QuoteModal extends Modal {
  private qmText!: HTMLTextAreaElement;
  private qmComment!: HTMLInputElement;
  private qmTags!: HTMLInputElement;
  private qmRef!: HTMLInputElement;
  private qmSelect: HTMLSelectElement | null = null;
  private qmMsg!: HTMLElement;
  private qmBusy = false;
  /** The Bookspace of the dialog when it has no selector. */
  private qmFixedRoot: string | null;

  constructor(app: App, private qmBooks: LoadedBook[], private qmInit: QuoteDialog, private qmDone: () => void) {
    super(app);
    this.qmFixedRoot = qmInit.root;
  }

  onOpen(): void {
    const { contentEl, qmInit: init } = this;
    const edit = init.edit;
    contentEl.addClass("bookspaces-quotes-modal");
    this.titleEl.setText(edit ? "Edit quote" : "Add quote");

    this.qmText = this.qmField("Quote", "textarea") as HTMLTextAreaElement;
    this.qmText.rows = 6;
    this.qmText.value = stripQuoteMarkers(edit?.text ?? init.text ?? "");
    this.qmText.setAttribute("placeholder", "Paste or type the quote");
    this.qmComment = this.qmField("Comment (optional)", "input") as HTMLInputElement;
    this.qmComment.value = edit ? stripTags(edit.comment) : "";
    this.qmTags = this.qmField("Tags (optional)", "input") as HTMLInputElement;
    this.qmTags.value = (edit?.tags ?? []).map((t) => `#${t}`).join(" ");
    this.qmTags.setAttribute("placeholder", "faith, category/topic");
    this.qmRef = this.qmField("Reference (optional)", "input") as HTMLInputElement;
    this.qmRef.value = edit?.reference ?? "";
    this.qmRef.setAttribute("placeholder", "Where it is from");

    if (!init.fixed && !edit) {
      const box = contentEl.createDiv({ cls: "bookspaces-quotes-field" });
      box.createEl("label", { cls: "bookspaces-quotes-label", text: "Bookspace" });
      const sel = (this.qmSelect = box.createEl("select", { cls: "bookspaces-quotes-select" }));
      sel.createEl("option", { text: "Choose a Bookspace", value: "" }).disabled = true;
      for (const b of byName(this.app, this.qmBooks)) sel.createEl("option", { text: bookLabel(this.app, b), value: b.root });
      sel.value = init.root ?? "";
      if (sel.value !== (init.root ?? "")) sel.value = "";
    }

    this.qmMsg = contentEl.createDiv({ cls: "bookspaces-quotes-warning is-hidden" });
    this.qmMsg.setAttribute("role", "alert");

    const actions = contentEl.createDiv({ cls: "bookspaces-quotes-actions" });
    actions.createEl("button", { cls: "bookspaces-quotes-cancel", text: "Cancel" }).addEventListener("click", () => this.close());
    if (!edit) actions.createEl("button", { cls: "bookspaces-quotes-again", text: "Save and add another" }).addEventListener("click", () => void this.qmGo(true));
    actions.createEl("button", { cls: "bookspaces-quotes-submit mod-cta", text: "Save" }).addEventListener("click", () => void this.qmGo(false));

    for (const el of [this.qmText, this.qmComment, this.qmTags, this.qmRef] as HTMLElement[]) {
      el.addEventListener("input", () => this.qmShow(""));
      el.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.isComposing || e.key !== "Enter") return;
        const chord = e.ctrlKey || e.metaKey;
        if (el === this.qmText && !chord) return; // Enter is a new line in the quote
        e.preventDefault();
        void this.qmGo(false);
      });
    }
    window.setTimeout(() => this.qmText.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private qmField(label: string, tag: "input" | "textarea"): HTMLInputElement | HTMLTextAreaElement {
    const box = this.contentEl.createDiv({ cls: "bookspaces-quotes-field" });
    box.createEl("label", { cls: "bookspaces-quotes-label", text: label });
    return tag === "input" ? box.createEl("input", { cls: "bookspaces-quotes-input", type: "text" }) : box.createEl("textarea", { cls: "bookspaces-quotes-textarea" });
  }

  private qmShow(text: string): void {
    this.qmMsg.toggleClass("is-hidden", !text);
    this.qmMsg.setText(text);
  }

  private qmRoot(): string | null {
    return this.qmSelect ? (this.qmSelect.value === "" ? null : this.qmSelect.value) : this.qmFixedRoot;
  }

  private async qmGo(again: boolean): Promise<void> {
    if (this.qmBusy) return;
    const text = stripQuoteMarkers(this.qmText.value);
    if (!text.trim()) {
      this.qmShow("Enter the quote first.");
      this.qmText.focus();
      return;
    }
    const root = this.qmRoot();
    const loaded = this.qmBooks.find((b) => b.root === root);
    if (root === null || !loaded) {
      this.qmShow("Choose a Bookspace first.");
      return;
    }
    if (!writableBook(loaded)) return;
    const draft = { comment: this.qmComment.value, tags: parseTagInput(this.qmTags.value), text, reference: cleanReference(this.qmRef.value) };
    this.qmBusy = true;
    try {
      const edit = this.qmInit.edit;
      const ok = edit ? await editInboxQuote(this.app, root, { line: edit.line, raw: edit.raw }, draft) : await addInboxQuote(this.app, root, draft);
      if (!ok) return;
      new Notice(edit ? `Saved to ${bookLabel(this.app, loaded)} Quotes` : `Added to ${bookLabel(this.app, loaded)} Quotes`);
      this.qmDone();
      if (again && !edit) {
        for (const el of [this.qmText, this.qmComment, this.qmTags, this.qmRef]) el.value = "";
        this.qmShow("");
        this.qmText.focus();
      } else this.close();
    } finally {
      this.qmBusy = false;
    }
  }
}

/** Open the Add quote dialog (or Edit, with `init.edit`). `done` runs after each successful write. */
export function openQuoteDialog(app: App, books: LoadedBook[], init: QuoteDialog, done: () => void = () => {}): void {
  new QuoteModal(app, books, init, done).open();
}

class ConfirmDelete extends Modal {
  constructor(app: App, private qmQuote: EditableQuote, private qmYes: () => void) {
    super(app);
  }
  onOpen(): void {
    this.contentEl.addClass("bookspaces-quotes-modal");
    this.titleEl.setText("Delete quote");
    const t = this.qmQuote.text.replace(/\s+/g, " ").trim();
    this.contentEl.createEl("p", { cls: "bookspaces-quotes-confirm", text: `Delete "${t.length > 80 ? `${t.slice(0, 80)}…` : t}" from ${QUOTES_NAME}?` });
    const actions = this.contentEl.createDiv({ cls: "bookspaces-quotes-actions" });
    actions.createEl("button", { cls: "bookspaces-quotes-cancel", text: "Cancel" }).addEventListener("click", () => this.close());
    actions.createEl("button", { cls: "bookspaces-quotes-delete mod-warning", text: "Delete" }).addEventListener("click", () => {
      this.close();
      this.qmYes();
    });
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Ask, then delete the quote's block. `done` runs after a successful delete. */
export function confirmDeleteQuote(app: App, root: string, quote: EditableQuote, done: () => void = () => {}): void {
  new ConfirmDelete(app, quote, () => void deleteInboxQuote(app, root, { line: quote.line, raw: quote.raw }).then((ok) => ok && done())).open();
}
