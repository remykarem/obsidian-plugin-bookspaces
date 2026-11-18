// Decides when a metadata `changed` event means a page's shown title changed (SPEC.md section 4a).

import type { App, TFile } from "obsidian";
import { MANIFEST_NAME, isInside, pageTitle } from "../vault/vaultIndex";

/** Remembers each page's last title so typing in a page body doesn't redraw the nav. */
export class TitleWatch {
  private seen = new Map<string, string>();
  constructor(private app: App) {}

  /** True when `f` is in the book at `root` (null: no book on show) and its title just changed. */
  changed(f: TFile, root: string | null): boolean {
    if (root === null || f.name === MANIFEST_NAME || !isInside(root, f.path)) return false;
    const title = pageTitle(this.app, f);
    const was = this.seen.get(f.path);
    this.seen.set(f.path, title);
    return was !== title;
  }
}
