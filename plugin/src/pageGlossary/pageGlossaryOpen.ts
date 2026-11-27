// The Page glossary's icon and opening a page "in place".

import { MarkdownView, getIconIds, type App, type TFile } from "obsidian";
import { openFromGeneratedView } from "../glossary";

export const VIEW_TYPE_PAGE_GLOSSARY = "bookspaces-page-glossary";

/** `book-a` (as the Glossary uses), else `book-open-text`, else `book-open`: whichever this Obsidian has. */
export function pageGlossaryIcon(): string {
  try {
    const ids = getIconIds();
    return ["book-a", "book-open-text"].find((n) => ids.includes(`lucide-${n}`)) ?? "book-open";
  } catch {
    return "book-open";
  }
}

/** The icon id, computed once at load so the view's getIcon() is a plain string. */
export const PAGE_GLOSSARY_ICON = pageGlossaryIcon();

/** Open `file` in the tab already showing it (else as a glossary jump does), so a definition on this page is reached in place. */
export async function openInPlace(app: App, file: TFile, eState?: Record<string, unknown>): Promise<void> {
  const { workspace } = app;
  const leaf = workspace.getLeavesOfType("markdown").find((l) => l.view instanceof MarkdownView && l.view.file?.path === file.path);
  if (!leaf) return openFromGeneratedView(app, file, eState);
  await leaf.openFile(file, eState ? { eState } : undefined);
  workspace.setActiveLeaf(leaf, { focus: true });
}
