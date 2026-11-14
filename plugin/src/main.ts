import { Plugin } from "obsidian";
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

    // Put the panel in the left sidebar (and so in the mobile drawer) without stealing focus.
    this.app.workspace.onLayoutReady(() => {
      if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) {
        void this.app.workspace.getLeftLeaf(false)?.setViewState({ type: VIEW_TYPE });
      }
    });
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
