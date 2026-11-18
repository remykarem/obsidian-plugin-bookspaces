// Opening the Glossary page, and opening a source page from it.

import { Platform, type App, type TFile, type WorkspaceLeaf } from "obsidian";
export const VIEW_TYPE_GLOSSARY = "bookspaces-glossary";

/** Open (or reuse) the Glossary page for the book at `root` in the main area. */
export async function openGlossary(app: App, root: string): Promise<void> {
  const { workspace } = app;
  const leaf: WorkspaceLeaf = workspace.getLeavesOfType(VIEW_TYPE_GLOSSARY)[0] ?? workspace.getLeaf(false);
  await leaf.setViewState({ type: VIEW_TYPE_GLOSSARY, state: { root }, active: true });
  await workspace.revealLeaf(leaf);
  if (Platform.isPhone) workspace.leftSplit.collapse();
}

/**
 * Open a page from the Glossary: on a phone just navigate; on a wide screen use the most recent
 * Markdown tab so the Glossary stays where it is (a new tab when there is none).
 */
export async function openFromGlossary(app: App, file: TFile, eState?: Record<string, unknown>): Promise<void> {
  const { workspace } = app;
  const leaf = Platform.isMobile ? workspace.getLeaf(false) : (workspace.getLeavesOfType("markdown")[0] ?? workspace.getLeaf("tab"));
  await leaf.openFile(file, eState ? { eState } : undefined);
  workspace.setActiveLeaf(leaf, { focus: true });
}
