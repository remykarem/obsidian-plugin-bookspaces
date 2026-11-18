import { Menu } from "obsidian";
import type { Pos } from "../gestures/contextGesture";

/** A menu item described as data. */
export interface MenuItemSpec {
  title: string;
  icon?: string;
  /** Only set for toggle-style items. */
  checked?: boolean;
  /** Only set when the item can be disabled; undefined leaves Obsidian's default. */
  enabled?: boolean;
  warning?: boolean;
  onClick: () => void;
}

export type MenuEntry = MenuItemSpec | "separator";

export function item(
  title: string,
  icon: string,
  enabled: boolean,
  onClick: () => void,
  warning = false,
): MenuItemSpec {
  return { title, icon, enabled, onClick, warning };
}

/** Build an Obsidian Menu from a list of item descriptions. */
export function buildMenu(entries: MenuEntry[]): Menu {
  const menu = new Menu();
  for (const e of entries) {
    if (e === "separator") {
      menu.addSeparator();
      continue;
    }
    menu.addItem((i) => {
      i.setTitle(e.title);
      if (e.checked !== undefined) i.setChecked(e.checked);
      if (e.icon !== undefined) i.setIcon(e.icon);
      if (e.enabled !== undefined) i.setDisabled(!e.enabled);
      i.onClick(e.onClick);
      if (e.warning) i.setWarning(true);
    });
  }
  return menu;
}

export function showAt(entries: MenuEntry[], pos: Pos): void {
  buildMenu(entries).showAtPosition(pos);
}
