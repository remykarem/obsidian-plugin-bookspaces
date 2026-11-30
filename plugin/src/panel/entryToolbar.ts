import { setIcon } from "obsidian";
import { ENTRY_ACTION_ICONS, ENTRY_ACTION_IDS, ENTRY_ACTION_LABELS, type EntryAction, type EntryActionId } from "./menus/entryActions";

/** The seven icon buttons above the filter box. Their state is set by `setToolbarState`. */
export function buildToolbar(parent: HTMLElement, onAction: (id: EntryActionId) => void): HTMLElement {
  const bar = parent.createDiv({ cls: "bookspaces-entry-toolbar", attr: { role: "toolbar" } });
  for (const id of ENTRY_ACTION_IDS) {
    const label = ENTRY_ACTION_LABELS[id];
    const b = bar.createDiv({
      cls: "clickable-icon bookspaces-action-btn is-disabled",
      attr: { "aria-label": label, title: label, role: "button", "aria-disabled": "true", "data-action": id },
    });
    setIcon(b, ENTRY_ACTION_ICONS[id]);
    b.addEventListener("click", () => b.getAttribute("aria-disabled") !== "true" && onAction(id));
  }
  return bar;
}

/** Enable the buttons `actions` allow; null (nothing to act on, or a read-only book) disables all. */
export function setToolbarState(bar: HTMLElement, actions: EntryAction[] | null): void {
  for (const b of Array.from(bar.querySelectorAll<HTMLElement>(".bookspaces-action-btn"))) {
    const on = !!actions?.find((a) => a.id === b.getAttribute("data-action"))?.enabled;
    b.setAttribute("aria-disabled", String(!on));
    b.toggleClass("is-disabled", !on);
  }
}
