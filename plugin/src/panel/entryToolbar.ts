import { setIcon } from "obsidian";
import { ENTRY_ACTION_ICONS, ENTRY_ACTION_IDS, ENTRY_ACTION_LABELS, type EntryActionId } from "./menus/entryActions";
import type { Pos } from "./gestures/contextGesture";

/** A toolbar button: one of the shared actions, or "more" (the current page's whole right-click menu). */
export type ToolbarId = EntryActionId | "more";
export interface ToolbarState {
  id: ToolbarId;
  /** The tooltip now (Remove reads "Remove heading" on a Part); the default when absent. */
  label?: string;
  enabled: boolean;
}

const TOOLBAR_IDS: ToolbarId[] = [...ENTRY_ACTION_IDS, "more"];
const LABELS: Record<ToolbarId, string> = { ...ENTRY_ACTION_LABELS, more: "More actions" };
const ICONS: Record<ToolbarId, string> = { ...ENTRY_ACTION_ICONS, more: "more-horizontal" };

/** The eight icon buttons above the filter box. Their state is set by `setToolbarState`. */
export function buildToolbar(parent: HTMLElement, onAction: (id: ToolbarId, pos: Pos) => void): HTMLElement {
  const bar = parent.createDiv({ cls: "bookspaces-entry-toolbar", attr: { role: "toolbar" } });
  for (const id of TOOLBAR_IDS) {
    const label = LABELS[id];
    const b = bar.createDiv({
      cls: "clickable-icon bookspaces-action-btn is-disabled",
      attr: { "aria-label": label, title: label, role: "button", "aria-disabled": "true", "data-action": id },
    });
    setIcon(b, ICONS[id]);
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") === "true") return;
      const r = b.getBoundingClientRect();
      onAction(id, { x: r.left, y: r.bottom }); // a menu opens just under the button
    });
  }
  return bar;
}

/** Enable the buttons `actions` allow; null (nothing to act on, or a read-only book) disables all. */
export function setToolbarState(bar: HTMLElement, actions: ToolbarState[] | null): void {
  for (const b of Array.from(bar.querySelectorAll<HTMLElement>(".bookspaces-action-btn"))) {
    const id = b.getAttribute("data-action") as ToolbarId;
    const state = actions?.find((a) => a.id === id);
    const on = !!state?.enabled;
    const label = state?.label ?? LABELS[id];
    b.setAttribute("aria-label", label);
    b.setAttribute("title", label);
    b.setAttribute("aria-disabled", String(!on));
    b.toggleClass("is-disabled", !on);
  }
}
