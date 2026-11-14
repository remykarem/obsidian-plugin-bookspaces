// "How do you want to start?" modal for Make this a Syllabus book. Large buttons for touch.

import { Modal, Setting, type App } from "obsidian";

export type StartChoice = "folder" | "summary" | "empty";

class StartModal extends Modal {
  private done = false;
  constructor(
    app: App,
    private folderName: string,
    private hasSummary: boolean,
    private resolve: (c: StartChoice | null) => void,
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(`Make "${this.folderName}" a Syllabus book`);
    this.contentEl.createEl("p", { text: "How do you want to start? Your notes are never changed." });
    this.option("From the folder structure", "Subfolders become parts; notes become entries.", "folder");
    if (this.hasSummary) this.option("From SUMMARY.md", "Convert the mdBook table of contents. SUMMARY.md is left as is.", "summary");
    this.option("Start empty", "Just the file; add entries yourself.", "empty");
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));
  }
  private option(name: string, desc: string, choice: StartChoice): void {
    new Setting(this.contentEl)
      .setName(name)
      .setDesc(desc)
      .addButton((b) =>
        b.setButtonText("Choose").setCta().onClick(() => {
          this.done = true;
          this.resolve(choice);
          this.close();
        }),
      );
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.done) this.resolve(null);
  }
}

/** Resolves to the chosen way to start, or null when cancelled. */
export function askStart(app: App, folderName: string, hasSummary: boolean): Promise<StartChoice | null> {
  return new Promise((resolve) => new StartModal(app, folderName, hasSummary, resolve).open());
}
