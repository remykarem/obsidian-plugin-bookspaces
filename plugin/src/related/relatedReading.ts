// The Related pages block in the reading view. Reading view draws a note as sections inside `.markdown-preview-sizer`;
// the block is one more element in that sizer, after the last section (before the `.mod-footer` Obsidian keeps there,
// when present). A post-processor would be per section, with no way to know which section is last, so the block is
// attached to the view instead: `sync` runs on layout and file changes and whenever the model changes, and a
// MutationObserver on the sizer moves the block back to the end when Obsidian adds sections after it.

import { MarkdownView, type App } from "obsidian";
import type { Scheduler } from "./relatedCounts";
import { HOST_CLASS } from "./relatedEditor";
import type { RelatedUi } from "./relatedUi";

export const SIZER = ".markdown-preview-sizer";
/** After a layout or file change the reading view may still be drawing: look once more after this long. */
export const RESYNC_MS = 300;

interface Mount {
  host: HTMLElement;
  sizer: HTMLElement;
  observer: MutationObserver | null;
}

/** The sizer of a reading view, or null when it is not drawn. */
function sizerOf(view: MarkdownView): HTMLElement | null {
  const preview = (view as unknown as { previewMode?: { containerEl?: HTMLElement } }).previewMode;
  return preview?.containerEl?.querySelector<HTMLElement>(SIZER) ?? view.containerEl?.querySelector<HTMLElement>(SIZER) ?? null;
}

/** Keep `host` the last thing in the sizer, before the footer. Does nothing when it already is. */
export function placeAtEnd(host: HTMLElement, sizer: HTMLElement): void {
  const footer = [...sizer.children].find((c) => c !== host && c.classList.contains("mod-footer")) ?? null;
  const ok = host.parentElement === sizer && (footer ? host.nextElementSibling === footer : host.nextElementSibling === null);
  if (!ok) sizer.insertBefore(host, footer);
}

export class ReadingMounts {
  private mounts = new Map<MarkdownView, Mount>();
  private disposed = false;
  private resyncToken = 0;

  constructor(private app: App, private ui: RelatedUi, private schedule: Scheduler) {}

  /** Make each reading view show (or not show) its block. */
  sync(): void {
    if (this.disposed) return;
    const live = new Set<MarkdownView>();
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView) live.add(view);
      if (view instanceof MarkdownView) this.syncOne(view);
    }
    for (const view of [...this.mounts.keys()]) if (!live.has(view)) this.drop(view);
  }

  /** `sync` now and once more shortly after, for a view still drawing. */
  syncSoon(): void {
    this.sync();
    const token = ++this.resyncToken;
    this.schedule(() => token === this.resyncToken && this.sync(), RESYNC_MS);
  }

  dispose(): void {
    this.disposed = true;
    for (const view of [...this.mounts.keys()]) this.drop(view);
  }

  /** The blocks currently attached (for tests). */
  get count(): number {
    return this.mounts.size;
  }

  private syncOne(view: MarkdownView): void {
    const path = view.file?.path;
    const sizer = view.getMode() === "preview" && path ? sizerOf(view) : null;
    if (!path || !sizer) return this.drop(view);
    let m = this.mounts.get(view);
    if (m && m.sizer !== sizer) {
      this.drop(view);
      m = undefined;
    }
    if (!m) {
      const host = document.createElement("div");
      host.className = HOST_CLASS;
      const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => placeAtEnd(host, sizer));
      m = { host, sizer, observer };
      this.mounts.set(view, m);
    }
    m.observer?.disconnect(); // our own changes are not news
    if (this.ui.render(m.host, path)) placeAtEnd(m.host, sizer);
    else m.host.remove();
    m.observer?.observe(sizer, { childList: true });
  }

  private drop(view: MarkdownView): void {
    const m = this.mounts.get(view);
    if (!m) return;
    m.observer?.disconnect();
    m.host.remove();
    this.mounts.delete(view);
  }
}
