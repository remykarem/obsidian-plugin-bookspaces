// Opening the Glossary page (and other generated pages), and opening a source page from one.

import { Platform, type App, type TFile, type WorkspaceLeaf } from "obsidian";
export const VIEW_TYPE_GLOSSARY = "bookspaces-glossary";

/** Open (or reuse) a generated page (Glossary, Tags) of type `type` for the book at `root` in the main area. */
export async function openGeneratedView(app: App, type: string, root: string, extra: Record<string, unknown> = {}): Promise<void> {
  const { workspace } = app;
  const leaf: WorkspaceLeaf = workspace.getLeavesOfType(type)[0] ?? workspace.getLeaf(false);
  await leaf.setViewState({ type, state: { root, ...extra }, active: true });
  await workspace.revealLeaf(leaf);
  if (Platform.isPhone) workspace.leftSplit.collapse();
}

/** Open (or reuse) the Glossary page for the book at `root` in the main area; with `term`, scroll to that term and highlight it. */
export const openGlossary = (app: App, root: string, term?: string): Promise<void> =>
  openGeneratedView(app, VIEW_TYPE_GLOSSARY, root, term ? { term, at: Date.now() } : {});

/**
 * Open a page from a generated page: on a phone just navigate; on a wide screen use the most recent
 * Markdown tab so the generated page stays where it is (a new tab when there is none).
 */
export async function openFromGeneratedView(app: App, file: TFile, eState?: Record<string, unknown>, state?: Record<string, unknown>): Promise<void> {
  const { workspace } = app;
  const leaf = Platform.isMobile ? workspace.getLeaf(false) : (workspace.getLeavesOfType("markdown")[0] ?? workspace.getLeaf("tab"));
  await leaf.openFile(file, eState || state ? { ...(eState ? { eState } : {}), ...(state ? { state } : {}) } : undefined);
  workspace.setActiveLeaf(leaf, { focus: true });
}
