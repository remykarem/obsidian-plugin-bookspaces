// What the editing view and the reading view share: the collapsed flag, opening a page, and drawing a page's block.

import type { App } from "obsidian";
import { TFile } from "obsidian";
import { renderRelatedBlock, type BlockDeps } from "./relatedBlock";
import { loadCollapsed, saveCollapsed } from "./relatedCollapse";
import { relatedSettingsFor } from "../core/relatedSettings";
import type { RelatedModel } from "./relatedModel";
import type { RelatedSnapshot } from "./relatedTypes";

export class RelatedUi {
  private collapsed: boolean | null = null;

  constructor(private app: App, readonly model: RelatedModel) {}

  get isCollapsed(): boolean {
    if (this.collapsed === null) this.collapsed = loadCollapsed(this.app);
    return this.collapsed;
  }

  /** Flip the flag, remember it on this device and redraw every block. */
  toggle(): void {
    this.collapsed = !this.isCollapsed;
    saveCollapsed(this.app, this.collapsed);
    this.model.poke();
  }

  /** Open a page of the block, in a new tab for a ctrl/cmd or middle click. */
  openPage(path: string, newTab: boolean): void {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) void this.app.workspace.getLeaf(newTab ? "tab" : false).openFile(f);
  }

  get showScore(): boolean {
    return relatedSettingsFor(this.app).get().score;
  }

  snapshot(path: string): RelatedSnapshot {
    return this.model.snapshotFor(path);
  }

  /** What a drawn block depends on: equal stamps draw equal blocks. */
  stamp(path: string): string {
    return JSON.stringify([this.snapshot(path), this.isCollapsed, this.showScore]);
  }

  /** Draw the block of the page at `path` into `host`; false when the page has none. */
  render(host: HTMLElement, path: string): boolean {
    const deps: BlockDeps = { collapsed: this.isCollapsed, showScore: this.showScore, toggle: () => this.toggle(), open: (p, tab) => this.openPage(p, tab) };
    return renderRelatedBlock(host, this.snapshot(path), deps);
  }
}
