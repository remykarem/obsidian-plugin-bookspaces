import type { App } from "obsidian";
import { referencedPaths, type Resolver } from "../core/model";
import type { Book } from "../core/parser";
import { bookProgress } from "../progress/progressCore";
import { progressFor } from "../progress/progressStore";

/**
 * The reading-progress bar above the list: the whole book, whatever the filter says. Hidden when the
 * book has no real pages. Real pages are the distinct existing pages its entries link to.
 */
export function renderProgressBar(body: HTMLElement, app: App, root: string, book: Book, resolver: Resolver): void {
  const { percent } = bookProgress(referencedPaths(book, resolver), progressFor(app).readPaths(root));
  if (percent === null) return;
  const bar = body.createDiv({ cls: "bookspaces-progress" });
  bar.setAttr("role", "progressbar");
  bar.setAttr("aria-valuemin", "0");
  bar.setAttr("aria-valuemax", "100");
  bar.setAttr("aria-valuenow", String(percent));
  const track = bar.createDiv({ cls: "bookspaces-progress-track" });
  track.createDiv({ cls: "bookspaces-progress-fill" }).style.width = `${percent}%`;
  bar.createSpan({ cls: "bookspaces-progress-text", text: `${percent}%` });
}
