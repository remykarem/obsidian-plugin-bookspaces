// The dialog that asks how the cards look before the Flashcards view opens: one page or two, and which fields go on each.
// Nothing is remembered: every time it opens it shows the defaults. It lives here (not in flashcards/) because the
// Glossary, Quotes and Concepts pages open it and none of them may import flashcards/.

import { Modal, type App } from "obsidian";
import {
  defaultLayout,
  fieldsOf,
  layoutProblem,
  type FlashcardField,
  type FlashcardLayout,
  type FlashcardSourceId,
} from "../core/flashcardFields";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { openGeneratedView } from "./glossaryOpen";

const TITLES: Record<FlashcardSourceId, string> = { glossary: "Glossary", quotes: "Quotes", concepts: "Concepts" };

export class FlashcardsModal extends Modal {
  // Members are prefixed `fm`: a name that clashes with an Obsidian Modal member can break the dialog.
  private fmPages: 1 | 2;
  private fmPage1: Set<FlashcardField>;
  private fmPage2: Set<FlashcardField>;
  private fmGroup2!: HTMLElement;
  private fmLegend1!: HTMLElement;
  private fmMsg!: HTMLElement;
  private fmStart!: HTMLButtonElement;
  private fmStarted = false;

  constructor(
    app: App,
    private fmRoot: string,
    private fmSourceId: FlashcardSourceId,
  ) {
    super(app);
    const d = defaultLayout(fmSourceId);
    this.fmPages = d.pages;
    this.fmPage1 = new Set(d.page1);
    this.fmPage2 = new Set(d.page2);
  }

  /** What the checkboxes say now, fields in table order. */
  fmLayout(): FlashcardLayout {
    const ids = fieldsOf(this.fmSourceId).map((f) => f.id);
    return {
      pages: this.fmPages,
      page1: ids.filter((id) => this.fmPage1.has(id)),
      page2: this.fmPages === 2 ? ids.filter((id) => this.fmPage2.has(id)) : [],
    };
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("bookspaces-fcm");
    this.titleEl.setText(`Flashcards · ${TITLES[this.fmSourceId]}`);

    const choices = contentEl.createDiv({ cls: "bookspaces-fcm-choices" });
    choices.setAttribute("role", "radiogroup");
    choices.setAttribute("aria-label", "Pages");
    for (const n of [1, 2] as const) {
      const label = choices.createEl("label", { cls: "bookspaces-fcm-choice" });
      const radio = label.createEl("input", { type: "radio", cls: "bookspaces-fcm-pages" });
      radio.name = "bookspaces-fcm-pages";
      radio.value = String(n);
      radio.checked = this.fmPages === n;
      label.createSpan({ text: n === 1 ? "1 page" : "2 pages (front and back)" });
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        this.fmPages = n;
        this.fmSync();
      });
    }

    this.fmLegend1 = this.fmGroup(contentEl, this.fmPage1, "bookspaces-fcm-page1").legend;
    const g2 = this.fmGroup(contentEl, this.fmPage2, "bookspaces-fcm-page2");
    this.fmGroup2 = g2.box;
    g2.legend.setText("Page 2 (back)");

    this.fmMsg = contentEl.createDiv({ cls: "bookspaces-fcm-msg" });
    this.fmMsg.setAttribute("role", "alert");
    const actions = contentEl.createDiv({ cls: "bookspaces-fcm-actions" });
    actions.createEl("button", { cls: "bookspaces-fcm-cancel", text: "Cancel" }).addEventListener("click", () => this.close());
    this.fmStart = actions.createEl("button", { cls: "bookspaces-fcm-start mod-cta", text: "Start" });
    this.fmStart.addEventListener("click", () => void this.fmGo());
    // Enter anywhere but on a button (which keeps its own Enter) starts.
    contentEl.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.isComposing || (e.target as HTMLElement | null)?.closest("button")) return;
      e.preventDefault();
      void this.fmGo();
    });
    this.fmSync();
    window.setTimeout(() => this.fmStart.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private fmGroup(parent: HTMLElement, on: Set<FlashcardField>, cls: string): { box: HTMLElement; legend: HTMLElement } {
    const box = parent.createEl("fieldset", { cls: `bookspaces-fcm-group ${cls}` });
    const legend = box.createEl("legend", { cls: "bookspaces-fcm-legend", text: "Page 1 (front)" });
    for (const f of fieldsOf(this.fmSourceId)) {
      const label = box.createEl("label", { cls: "bookspaces-fcm-check" });
      const cb = label.createEl("input", { type: "checkbox", cls: "bookspaces-fcm-field" });
      cb.value = f.id;
      cb.checked = on.has(f.id);
      label.createSpan({ text: f.label });
      cb.addEventListener("change", () => {
        if (cb.checked) on.add(f.id);
        else on.delete(f.id);
        this.fmSync();
      });
    }
    return { box, legend };
  }

  /** Show the groups the page count needs, and Start only when every shown page has a field. */
  private fmSync(): void {
    const one = this.fmPages === 1;
    this.fmGroup2.hidden = one;
    this.fmGroup2.toggleClass("is-hidden", one);
    this.fmLegend1.setText(one ? "On the card" : "Page 1 (front)");
    const problem = layoutProblem(this.fmLayout());
    this.fmMsg.setText(problem ?? "");
    this.fmMsg.toggleClass("is-hidden", !problem);
    this.fmStart.disabled = !!problem;
  }

  private async fmGo(): Promise<void> {
    if (this.fmStarted || layoutProblem(this.fmLayout())) return;
    this.fmStarted = true;
    const layout = this.fmLayout();
    this.close();
    await openGeneratedView(this.app, VIEW_TYPE_FLASHCARDS, this.fmRoot, { source: this.fmSourceId, layout });
  }
}

/** Ask how the cards look, then open the Flashcards view for the book at `root`; Cancel opens nothing. */
export function openFlashcardsDialog(app: App, root: string, source: FlashcardSourceId): void {
  new FlashcardsModal(app, root, source).open();
}
