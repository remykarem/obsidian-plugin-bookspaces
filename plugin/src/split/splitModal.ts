// The level choice for "Split by heading": one large button per offered heading level.

import { Modal, Setting, type App } from "obsidian";
import { choiceLabel, type LevelChoice } from "./splitPlan";

class SplitModal extends Modal {
  private chosen: number | null = null;
  constructor(
    app: App,
    private pageName: string,
    private choices: LevelChoice[],
    private resolve: (level: number | null) => void,
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(`Split "${this.pageName}" by heading`);
    this.contentEl.createEl("p", { text: "One new page per heading of this level. Your page is kept as it is." });
    for (const c of this.choices) {
      new Setting(this.contentEl).addButton((b) => b.setButtonText(choiceLabel(c)).onClick(() => this.pick(c.level)));
    }
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));
  }
  private pick(level: number): void {
    this.chosen = level;
    this.close();
  }
  onClose(): void {
    this.contentEl.empty();
    this.resolve(this.chosen);
  }
}

/** Resolves to the chosen level, or null when cancelled. */
export function askSplitLevel(app: App, pageName: string, choices: LevelChoice[]): Promise<number | null> {
  return new Promise((resolve) => new SplitModal(app, pageName, choices, resolve).open());
}
