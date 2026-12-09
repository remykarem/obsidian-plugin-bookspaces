// Small modal dialogs: text prompt, file / target / folder pickers. Each returns a promise.

import { FuzzySuggestModal, Modal, Setting, SuggestModal, type App, type TFile, type TFolder } from "obsidian";
import type { DisplayTitle } from "../../core/model";
import type { Book, Entry } from "../../core/parser";
import { pageTitle } from "../../vault/vaultIndex";

/**
 * Shared by the suggest modals: resolve with the chosen item, or with null if the modal closes
 * without a choice. onChooseItem may run after onClose, so "cancelled" waits a tick.
 */
function choiceResolver<T>(resolve: (v: T | null) => void) {
  let chosen = false;
  return {
    choose(v: T): void {
      chosen = true;
      resolve(v);
    },
    closed(): void {
      window.setTimeout(() => {
        if (!chosen) resolve(null);
      }, 0);
    },
  };
}

// ------------------------------------------------------------------ text prompt

class TextPrompt extends Modal {
  private value: string;
  private done = false;
  constructor(
    app: App,
    private heading: string,
    private placeholder: string,
    initial: string,
    private resolve: (v: string | null) => void,
  ) {
    super(app);
    this.value = initial;
  }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    const input = this.buildInput();
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => b.setButtonText("OK").setCta().onClick(() => this.submit()));
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  }
  private buildInput(): HTMLInputElement {
    const input = this.contentEl.createEl("input", {
      type: "text",
      attr: { placeholder: this.placeholder, enterkeyhint: "done" },
    });
    input.value = this.value;
    input.style.width = "100%";
    input.addEventListener("input", () => (this.value = input.value));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        this.submit();
      }
    });
    return input;
  }
  private submit(): void {
    const v = this.value.trim();
    if (!v) return;
    this.done = true;
    this.resolve(v);
    this.close();
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.done) this.resolve(null);
  }
}

/** Ask for one line of text. Resolves to null when cancelled or empty. */
export function promptText(app: App, heading: string, placeholder = "", initial = ""): Promise<string | null> {
  return new Promise((resolve) => new TextPrompt(app, heading, placeholder, initial, resolve).open());
}

// ------------------------------------------------------------------ confirm

class ConfirmModal extends Modal {
  private done = false;
  constructor(
    app: App,
    private heading: string,
    private message: string,
    private action: string,
    private resolve: (ok: boolean) => void,
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    this.contentEl.createEl("p", { text: this.message });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) =>
        b.setButtonText(this.action).setWarning().onClick(() => {
          this.done = true;
          this.resolve(true);
          this.close();
        }),
      );
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.done) this.resolve(false);
  }
}

/** Ask a yes/no question. Resolves true on the action button, false on Cancel or dismiss. */
export function confirmDialog(app: App, heading: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) => new ConfirmModal(app, heading, message, action, resolve).open());
}

// ------------------------------------------------------------------ file picker

class FilePicker extends FuzzySuggestModal<TFile> {
  private choice;
  constructor(
    app: App,
    private files: TFile[],
    placeholder: string,
    resolve: (f: TFile | null) => void,
  ) {
    super(app);
    this.choice = choiceResolver(resolve);
    this.setPlaceholder(placeholder);
  }
  getItems(): TFile[] {
    return this.files;
  }
  getItemText(f: TFile): string {
    // Search by title as well as by path; show both so similar titles can be told apart.
    const title = pageTitle(this.app, f);
    return title === f.basename ? f.path : `${title}  (${f.path})`;
  }
  onChooseItem(f: TFile): void {
    this.choice.choose(f);
  }
  onClose(): void {
    this.choice.closed();
  }
}

export function pickFile(app: App, files: TFile[], placeholder: string): Promise<TFile | null> {
  return new Promise((resolve) => new FilePicker(app, files, placeholder, resolve).open());
}

// ------------------------------------------------------------------ target picker

export interface PlaceTarget {
  label: string;
  /** source line of the part or entry to place under; null means the end of the book */
  line: number | null;
  type?: "part" | "entry";
  title?: string;
  raw?: string;
}

class TargetPicker extends SuggestModal<PlaceTarget> {
  private choice;
  constructor(
    app: App,
    private targets: PlaceTarget[],
    resolve: (t: PlaceTarget | null) => void,
    placeholder: string,
  ) {
    super(app);
    this.choice = choiceResolver(resolve);
    this.setPlaceholder(placeholder);
  }
  getSuggestions(query: string): PlaceTarget[] {
    const q = query.trim().toLowerCase();
    return q ? this.targets.filter((t) => t.label.toLowerCase().includes(q)) : this.targets;
  }
  renderSuggestion(t: PlaceTarget, el: HTMLElement): void {
    el.setText(t.label);
    el.style.whiteSpace = "pre";
  }
  onChooseSuggestion(t: PlaceTarget): void {
    this.choice.choose(t);
  }
  onClose(): void {
    this.choice.closed();
  }
}

/** Parts and entries of a book, as places a page can be put under. */
export function placeTargets(book: Book, text: string, display?: DisplayTitle): PlaceTarget[] {
  const lines = text.split(/\r?\n/);
  const out: PlaceTarget[] = [{ label: "(end of book)", line: null }];
  const visit = (e: Entry, depth: number) => {
    out.push({ label: `${"  ".repeat(depth + 1)}${(!e.titled && display?.(e)) || e.title}`, line: e.line, type: "entry", title: e.title, raw: lines[e.line] });
    e.children.forEach((c) => visit(c, depth + 1));
  };
  for (const n of book.nodes) {
    if (n.type === "part") out.push({ label: `${/^#+/.exec(lines[n.line])?.[0] ?? "##"} ${n.title}`, line: n.line, type: "part", title: n.title, raw: lines[n.line] });
    else if (n.type === "entry") visit(n, 0);
  }
  return out;
}

/** `exclude`: source lines that must not be offered (an entry being moved can't go inside itself). */
export function pickTarget(
  app: App,
  book: Book,
  text: string,
  exclude: ReadonlySet<number> = new Set(),
  display?: DisplayTitle,
  placeholder = "Place under…",
): Promise<PlaceTarget | null> {
  const targets = placeTargets(book, text, display).filter((t) => t.line === null || !exclude.has(t.line));
  return new Promise((resolve) => new TargetPicker(app, targets, resolve, placeholder).open());
}

// ------------------------------------------------------------------ folder picker

class FolderPicker extends FuzzySuggestModal<TFolder> {
  private choice;
  constructor(
    app: App,
    private folders: TFolder[],
    resolve: (f: TFolder | null) => void,
  ) {
    super(app);
    this.choice = choiceResolver(resolve);
    this.setPlaceholder("Save the new page in…");
  }
  getItems(): TFolder[] {
    return this.folders;
  }
  getItemText(f: TFolder): string {
    return f.isRoot() ? "/" : f.path;
  }
  onChooseItem(f: TFolder): void {
    this.choice.choose(f);
  }
  onClose(): void {
    this.choice.closed();
  }
}

export function pickFolder(app: App, folders: TFolder[]): Promise<TFolder | null> {
  return new Promise((resolve) => new FolderPicker(app, folders, resolve).open());
}
