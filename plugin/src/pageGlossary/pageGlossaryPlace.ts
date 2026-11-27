// Keeps the Page glossary tab in the right sidebar, so its icon sits beside Backlinks / Outline without running a
// command. Obsidian shows a view's tab icon only while a leaf of it exists, and it detaches a plugin's leaves when the
// plugin unloads, so the tab is put back on every layout-ready unless the user closed it (pageGlossaryDismiss.ts).

import type { App, Plugin, WorkspaceLeaf } from "obsidian";
import { VIEW_TYPE_PAGE_GLOSSARY } from "./pageGlossaryOpen";
import { PageGlossaryView } from "./pageGlossaryView";
import { isDismissed, markUnloading, setDismissed } from "./pageGlossaryDismiss";

interface MaybeDeferred {
  loadIfDeferred?: () => Promise<void>;
}

/** Obsidian (1.7.2+) restores a background tab as a deferred view that builds nothing until shown: load it now. */
async function load(leaf: unknown): Promise<void> {
  try {
    await (leaf as MaybeDeferred).loadIfDeferred?.();
  } catch (e) {
    console.error("Bookspaces: couldn't load the Page glossary view", e);
  }
}

/** After the layout is ready, load the tab if restored deferred, and put it back if it is missing and not dismissed. */
export function placePageGlossary(plugin: Plugin): void {
  const { workspace } = plugin.app;
  markUnloading(false);
  plugin.register(() => markUnloading());
  window.addEventListener("beforeunload", beforeUnload);
  plugin.register(() => window.removeEventListener("beforeunload", beforeUnload));
  plugin.registerEvent(workspace.on("quit", () => markUnloading()));
  workspace.onLayoutReady(() => void placeMissing(plugin.app).catch((e) => console.error("Bookspaces: couldn't place the Page glossary tab", e)));
  const ensure = () => void ensureAll(plugin.app);
  plugin.registerEvent(workspace.on("active-leaf-change", ensure));
  plugin.registerEvent(workspace.on("layout-change", ensure));
}

function beforeUnload(): void {
  markUnloading();
}

let running = false;
/** Load and set up every leaf of the view, including tabs restored from the saved layout that Obsidian never opened. */
export async function ensureAll(app: App): Promise<void> {
  if (running) return;
  running = true;
  try {
    const leaves = app.workspace.getLeavesOfType(VIEW_TYPE_PAGE_GLOSSARY);
    if (leaves.length) setDismissed(app, false); // the tab is open again, by any means
    for (const leaf of leaves) {
      await load(leaf);
      if (!isAttached(leaf)) {
        await repair(app, leaf);
        continue;
      }
      const view = (leaf as { view?: unknown }).view;
      if (view instanceof PageGlossaryView) await view.ensureOpen();
    }
  } catch (e) {
    console.error("Bookspaces: Page glossary setup", e);
  } finally {
    running = false;
  }
}

/** True unless Obsidian built the view but never attached its element to the leaf (a "shell" tab). Unknown counts as attached. */
export function isAttached(leaf: unknown): boolean {
  const l = leaf as { containerEl?: HTMLElement; view?: { containerEl?: HTMLElement } };
  if (!l.containerEl || !l.view?.containerEl) return true;
  return l.containerEl.contains(l.view.containerEl);
}

let repaired = false;
/** Test hook: allow a repair again. */
export function resetRepair(): void {
  repaired = false;
}
/** Detach a shell tab and create it afresh, once per session (no loops). Returns the new leaf, or null. */
async function repair(app: App, leaf: WorkspaceLeaf): Promise<WorkspaceLeaf | null> {
  console.warn("Bookspaces: Page glossary tab did not attach", leaf);
  if (repaired) return null;
  repaired = true;
  leaf.detach();
  const fresh = app.workspace.getRightLeaf(false);
  if (!fresh) return null;
  await fresh.setViewState({ type: VIEW_TYPE_PAGE_GLOSSARY, active: true });
  await load(fresh);
  if (!isAttached(fresh)) console.error("Bookspaces: Page glossary tab still did not attach after a retry", fresh);
  return fresh;
}

/** Create the tab (no reveal, no focus) when none exists. False when there is no right split yet. */
async function createLeaf(app: App): Promise<boolean> {
  if (app.workspace.getLeavesOfType(VIEW_TYPE_PAGE_GLOSSARY).length) return true;
  const leaf = app.workspace.getRightLeaf(false);
  if (!leaf) return false; // no right split yet (mobile): try again next time
  await leaf.setViewState({ type: VIEW_TYPE_PAGE_GLOSSARY, active: false });
  await load(leaf);
  if (!isAttached(leaf)) await repair(app, leaf);
  return true;
}

async function placeMissing(app: App): Promise<void> {
  await ensureAll(app);
  if (app.workspace.getLeavesOfType(VIEW_TYPE_PAGE_GLOSSARY).length || isDismissed(app)) return;
  if (await createLeaf(app)) await ensureAll(app);
}

/** The settings button: forget the dismissal, make sure the tab exists, and show it. */
export async function showPageGlossary(app: App): Promise<void> {
  setDismissed(app, false);
  if (!(await createLeaf(app))) return;
  await ensureAll(app);
  const leaf = app.workspace.getLeavesOfType(VIEW_TYPE_PAGE_GLOSSARY)[0];
  if (leaf) await app.workspace.revealLeaf(leaf);
}
