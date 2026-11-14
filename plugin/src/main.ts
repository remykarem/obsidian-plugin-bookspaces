import { Notice, Plugin } from "obsidian";
import { MANIFEST_NAME } from "./vaultIndex";
import { SyllabusView, VIEW_TYPE } from "./view";

export default class SyllabusPlugin extends Plugin {
  async onload(): Promise<void> {
    this.registerView(VIEW_TYPE, (leaf) => new SyllabusView(leaf));

    this.addRibbonIcon("book-open", "Open Syllabus", () => void this.activateView());
    this.addCommand({
      id: "open-panel",
      name: "Open panel",
      callback: () => void this.activateView(),
    });

    this.addCommand({
      id: "create-syllabus",
      name: `Create ${MANIFEST_NAME} in this note's folder`,
      callback: () => void this.createManifest(),
    });

    // Put the panel in the left sidebar (and so in the mobile drawer) without stealing focus.
    this.app.workspace.onLayoutReady(() => {
      if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) {
        void this.app.workspace.getLeftLeaf(false)?.setViewState({ type: VIEW_TYPE });
      }
    });
  }

  /** Turn the active note's folder into a book. */
  private async createManifest(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new Notice("Open a note in the folder you want to turn into a book first.");
      return;
    }
    const folder = file.parent;
    const dir = !folder || folder.isRoot() ? "" : folder.path;
    const path = dir ? `${dir}/${MANIFEST_NAME}` : MANIFEST_NAME;
    if (this.app.vault.getAbstractFileByPath(path)) {
      new Notice(`${path} already exists.`);
      return;
    }
    const name = (dir ? dir.split("/").pop()! : this.app.vault.getName()).replace(/["\\]/g, "");
    await this.app.vault.create(path, `---\nsyllabusVersion: 1\nsyllabusTitle: "${name}"\n---\n\n`);
    new Notice(`Created ${path}. Open the Syllabus panel and use the pencil to add entries.`);
  }

  private async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      const created = workspace.getLeftLeaf(false);
      if (!created) return;
      await created.setViewState({ type: VIEW_TYPE, active: true });
      leaf = created;
    }
    await workspace.revealLeaf(leaf);
  }
}
