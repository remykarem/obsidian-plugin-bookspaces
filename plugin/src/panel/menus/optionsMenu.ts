// The gear menu's option items, generated from OPTION_SCHEMA. Pure: no Obsidian runtime needed.

import type { MenuEntry } from "./menuSpec";
import { OPTION_SCHEMA, type OptionSpec, type Options } from "../../core/options";

type Values = Record<string, string | number | boolean>;
/** Returns the click handler that writes `values` to the book's frontmatter. */
type Setter = (values: Values) => () => void;

function toggleEntry(spec: OptionSpec, options: Options, set: Setter): MenuEntry {
  const menu = spec.menu as Extract<NonNullable<OptionSpec["menu"]>, { type: "toggle" }>;
  const value = options[spec.field];
  if (menu.on !== undefined && menu.off !== undefined) {
    const isOn = value === menu.on;
    return { title: menu.title, checked: isOn, onClick: set({ [spec.key]: isOn ? menu.off : menu.on }) };
  }
  return { title: menu.title, checked: value === true, onClick: set({ [spec.key]: value !== true }) };
}

function choiceEntries(spec: OptionSpec, options: Options, set: Setter): MenuEntry[] {
  const menu = spec.menu as Extract<NonNullable<OptionSpec["menu"]>, { type: "choice" }>;
  return menu.choices.map(
    (c): MenuEntry => ({
      title: c.title,
      checked: options[spec.field] === c.value,
      onClick: set({ [spec.key]: c.value }),
    }),
  );
}

const menuOf = (type: "toggle" | "choice") => (s: OptionSpec) => s.menu?.type === type;

/**
 * Toggles first, then one group per choice option, separated by "separator" entries.
 * No separator at the start or the end.
 */
export function optionMenuEntries(options: Options, set: Setter): MenuEntry[] {
  const toggles = OPTION_SCHEMA.filter(menuOf("toggle")).map((s) => toggleEntry(s, options, set));
  const groups = OPTION_SCHEMA.filter(menuOf("choice")).map((s) => choiceEntries(s, options, set));
  const out: MenuEntry[] = [...toggles];
  for (const g of groups) {
    if (out.length) out.push("separator");
    out.push(...g);
  }
  return out;
}

/** "Expand all" / "Collapse all", only for a collapsible book. Device state, not frontmatter. */
export function expandCollapseEntries(options: Options, apply: (t: "expanded" | "collapsed") => void): MenuEntry[] {
  if (!options.collapsible) return [];
  return [
    { title: "Expand all", icon: "chevrons-up-down", onClick: () => apply("expanded") },
    { title: "Collapse all", icon: "chevrons-down-up", onClick: () => apply("collapsed") },
  ];
}
