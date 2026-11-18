// The "deepest heading level" dialog for Convert note into a Bookspace: a level choice, a live
// preview of BOOKSPACE.md and the counts. Large controls for touch.

import { Modal, Setting, type App } from "obsidian";

export interface LevelPreview {
  /** first lines of the BOOKSPACE.md body */
  text: string;
  /** e.g. "12 pages, 3 stubs, 4 folders" */
  counts: string;
}

class LevelModal extends Modal {
  private done = false;
  private level: number;
  private pre!: HTMLElement;
  private counts!: HTMLElement;
  constructor(
    app: App,
    private noteName: string,
    private levels: number[],
    private preview: (level: number) => LevelPreview,
    private resolve: (l: number | null) => void,
  ) {
    super(app);
    this.level = levels[0];
  }
  onOpen(): void {
    this.titleEl.setText(`Convert "${this.noteName}" into a Bookspace`);
    this.contentEl.createEl("p", { text: "Split at which heading level? Your note is kept as it is." });
    const select = this.contentEl.createEl("select", { cls: "bookspaces-explode-level" });
    for (const l of this.levels) select.createEl("option", { text: `H${l}: ${"#".repeat(l)} headings`, attr: { value: String(l) } });
    select.addEventListener("change", () => this.pick(Number(select.value)));
    this.counts = this.contentEl.createEl("p", { cls: "bookspaces-explode-counts" });
    this.pre = this.contentEl.createEl("pre", { cls: "bookspaces-explode-preview" });
    this.pick(this.level);
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => b.setButtonText("OK").setCta().onClick(() => this.submit()));
  }
  private pick(level: number): void {
    this.level = level;
    const p = this.preview(level);
    this.counts.setText(p.counts);
    this.pre.setText(p.text);
  }
  private submit(): void {
    this.done = true;
    this.resolve(this.level);
    this.close();
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.done) this.resolve(null);
  }
}

/** Resolves to the chosen level, or null when cancelled. `levels` is never empty. */
export function askLevel(
  app: App,
  noteName: string,
  levels: number[],
  preview: (level: number) => LevelPreview,
): Promise<number | null> {
  return new Promise((resolve) => new LevelModal(app, noteName, levels, preview, resolve).open());
}
