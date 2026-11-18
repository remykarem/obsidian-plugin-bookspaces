// Confirmation for "Refresh titles from pages": the count and a few old -> new examples.

import { Modal, Setting, type App } from "obsidian";
import { summarizeChanges } from "./refreshSummary";
import type { TitleChange } from "./refreshTitles";

const MAX_EXAMPLES = 8;

class RefreshModal extends Modal {
  private done = false;
  constructor(
    app: App,
    private changes: TitleChange[],
    private resolve: (ok: boolean) => void,
  ) {
    super(app);
  }
  onOpen(): void {
    const n = this.changes.length;
    this.titleEl.setText("Refresh titles from pages");
    this.contentEl.createEl("p", { text: "Titles now come from the pages themselves. A link like [[Note]] shows its page's current title, so the extra text in [[Note|Alias]] is removed." });
    this.contentEl.createEl("p", { text: `${summarizeChanges(this.changes)} in BOOKSPACE.md. Your notes are not touched.` });
    const list = this.contentEl.createEl("ul");
    for (const c of this.changes.slice(0, MAX_EXAMPLES)) list.createEl("li", { text: `${c.from} → ${c.to}` });
    if (n > MAX_EXAMPLES) this.contentEl.createEl("p", { text: `...and ${n - MAX_EXAMPLES} more.` });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) =>
        b.setButtonText("Apply").setCta().onClick(() => {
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

/** Resolves true on Apply, false on Cancel or dismiss. */
export function confirmRefresh(app: App, changes: TitleChange[]): Promise<boolean> {
  return new Promise((resolve) => new RefreshModal(app, changes, resolve).open());
}
