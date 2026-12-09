// The Related pages block: one function draws it from a snapshot, for the editing view and the reading view alike.
// It touches nothing but the element it is given.

import { Keymap, setIcon } from "obsidian";
import { scorePercent } from "../core/related";
import type { RelatedSnapshot } from "./relatedTypes";

export const BLOCK_CLASS = "bookspaces-related";
export const HEADING = "Related pages";
export const NONE_TEXT = "No related pages yet.";
export const WAITING_TEXT = "Indexing glossary…";
export const fromBookText = (title: string): string => `from ${title}`;
export const indexingText = (done: number, total: number): string => `Indexing ${done} / ${total} pages…`;

export interface BlockDeps {
  collapsed: boolean;
  /** Show each row's similarity score badge. */
  showScore: boolean;
  /** The heading was activated: flip and remember the collapsed state, then redraw. */
  toggle(): void;
  /** A page was activated; `newTab` for a ctrl/cmd-click or a middle click. */
  open(path: string, newTab: boolean): void;
}

/** Draw the block into `host` (its content is replaced). Returns false, leaving `host` empty, when there is nothing to show. */
export function renderRelatedBlock(host: HTMLElement, snap: RelatedSnapshot, deps: BlockDeps): boolean {
  host.empty();
  host.removeClass(BLOCK_CLASS);
  if (snap.kind === "hidden") return false;
  host.addClass(BLOCK_CLASS);
  host.toggleClass("is-collapsed", deps.collapsed);
  const head = host.createDiv({ cls: "bookspaces-related-head", attr: { role: "button", tabindex: "0", "aria-expanded": String(!deps.collapsed) } });
  setIcon(head.createSpan({ cls: "bookspaces-related-chevron" }), deps.collapsed ? "chevron-right" : "chevron-down");
  head.createSpan({ cls: "bookspaces-related-title", text: HEADING });
  head.addEventListener("click", () => deps.toggle());
  head.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    deps.toggle();
  });
  if (deps.collapsed) return true;
  const body = host.createDiv({ cls: "bookspaces-related-body" });
  if (snap.kind === "waiting") body.createDiv({ cls: "bookspaces-related-note", text: WAITING_TEXT });
  else if (snap.kind === "indexing") body.createDiv({ cls: "bookspaces-related-note", text: indexingText(snap.done, snap.total) });
  else if (!snap.rows.length) body.createDiv({ cls: "bookspaces-related-note", text: NONE_TEXT });
  else {
    for (const r of snap.rows) {
      const row = body.createDiv({ cls: "bookspaces-related-row" });
      const top = row.createDiv({ cls: "bookspaces-related-main" });
      const link = top.createEl("a", { cls: "bookspaces-related-link", text: r.title, attr: { href: "#", "data-path": r.path } });
      link.addEventListener("click", (e) => {
        e.preventDefault();
        deps.open(r.path, !!Keymap.isModEvent(e));
      });
      link.addEventListener("auxclick", (e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        deps.open(r.path, true);
      });
      if (r.book) top.createSpan({ cls: "bookspaces-related-book", text: fromBookText(r.book) });
      if (r.linked) top.createSpan({ cls: "bookspaces-related-linked", text: "linked" });
      if (deps.showScore) {
        const pct = `${scorePercent(r.score)}%`;
        top.createSpan({ cls: "bookspaces-related-score", text: pct, attr: { title: `Similarity ${pct}`, "aria-label": `Similarity ${pct}` } });
      }
      if (r.shared.length) row.createDiv({ cls: "bookspaces-related-shares", text: `shares: ${r.shared.join(", ")}` });
    }
  }
  return true;
}
