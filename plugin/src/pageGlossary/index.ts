// Public entry of the Page glossary: what code outside pageGlossary/ may import.
import type { Plugin } from "obsidian";
import { PageGlossaryView } from "./pageGlossaryView";
import { placePageGlossary, showPageGlossary } from "./pageGlossaryPlace";
import { markUnloading } from "./pageGlossaryDismiss";
import { VIEW_TYPE_PAGE_GLOSSARY, pageGlossaryIcon } from "./pageGlossaryOpen";

export { showPageGlossary, markUnloading as markPageGlossaryUnloading, PageGlossaryView, VIEW_TYPE_PAGE_GLOSSARY, pageGlossaryIcon };

/** The view and its sidebar tab. */
export function registerPageGlossary(plugin: Plugin): void {
  plugin.registerView(VIEW_TYPE_PAGE_GLOSSARY, (leaf) => new PageGlossaryView(leaf));
  placePageGlossary(plugin);
}
