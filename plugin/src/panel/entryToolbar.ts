import { getIconIds, setIcon } from "obsidian";
import { ENTRY_ACTION_IDS, ENTRY_ACTION_LABELS, type EntryAction, type EntryActionId } from "./menus/entryActions";

/** Icon candidates per action, best first; the last name is always present in Obsidian. */
const ICONS: Record<EntryActionId, string[]> = {
  child: ["corner-down-right"],
  below: ["plus"],
  stub: ["square-dashed", "file-minus", "eraser"],
  separator: ["separator-horizontal", "minus"],
  part: ["heading"],
  remove: ["trash-2", "trash"],
};

/** The first candidate this Obsidian bundles (getIconIds lists `lucide-` names), else the last. */
export function pickIcon(names: string[]): string {
  try {
    const ids = getIconIds();
    return names.find((n) => ids.includes(`lucide-${n}`)) ?? names[names.length - 1];
  } catch {
    return names[names.length - 1];
  }
}

/** The six icon buttons above the filter box. Their state is set by `setToolbarState`. */
export function buildToolbar(parent: HTMLElement, onAction: (id: EntryActionId) => void): HTMLElement {
  const bar = parent.createDiv({ cls: "bookspaces-entry-toolbar", attr: { role: "toolbar" } });
  for (const id of ENTRY_ACTION_IDS) {
    const label = ENTRY_ACTION_LABELS[id];
    const b = bar.createDiv({
      cls: "clickable-icon bookspaces-action-btn is-disabled",
      attr: { "aria-label": label, title: label, role: "button", "aria-disabled": "true", "data-action": id },
    });
    setIcon(b, pickIcon(ICONS[id]));
    b.addEventListener("click", () => b.getAttribute("aria-disabled") !== "true" && onAction(id));
  }
  return bar;
}

/** Enable the buttons the current entry allows; null (no current entry) disables all. */
export function setToolbarState(bar: HTMLElement, actions: EntryAction[] | null): void {
  for (const b of Array.from(bar.querySelectorAll<HTMLElement>(".bookspaces-action-btn"))) {
    const on = !!actions?.find((a) => a.id === b.getAttribute("data-action"))?.enabled;
    b.setAttribute("aria-disabled", String(!on));
    b.toggleClass("is-disabled", !on);
  }
}
