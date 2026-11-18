import { Notice, TFile, TFolder, type App, type Plugin, type TAbstractFile, type WorkspaceLeaf } from "obsidian";
import { MANIFEST_NAME, findManifests, rootOf } from "../vault/vaultIndex";
import { revealTarget, type RevealTarget } from "./reveal";

/** The only part of the Bookspaces panel view we drive (structural, so this file need not import panel/). */
export interface BookShower { showBook(root: string, path?: string): void }

/** The explorer view's undocumented API; every use is type-checked. */
interface ExplorerLike {
  revealInFolder?: (file: TAbstractFile) => void;
}

const bookRoots = (app: App): string[] => findManifests(app).map(rootOf);

/**
 * Reveal a book's root folder in the Files explorer, highlighted. Uses the undocumented
 * `revealInFolder` on the file-explorer view; falls back to a Notice (we never open files).
 */
export async function revealInFiles(app: App, root: string): Promise<void> {
  const folder = root === "" ? app.vault.getRoot() : app.vault.getAbstractFileByPath(root);
  if (!(folder instanceof TFolder)) return void new Notice("That book's folder no longer exists.");
  const leaf: WorkspaceLeaf | undefined = app.workspace.getLeavesOfType("file-explorer")[0];
  if (!leaf) return void new Notice("Open the Files view to reveal this folder.");
  try {
    await app.workspace.revealLeaf(leaf);
    const view = leaf.view as unknown as ExplorerLike;
    if (typeof view.revealInFolder === "function") {
      view.revealInFolder(folder);
      return;
    }
  } catch (e) {
    console.error("Bookspaces: reveal in Files failed", e);
  }
  new Notice("Couldn't highlight the folder in Files; this Obsidian version doesn't support it.");
}

/** Show the book (and the page's row) in the Bookspaces panel. */
async function applyTarget(activate: () => Promise<BookShower | null>, t: RevealTarget): Promise<void> {
  const view = await activate();
  if (!view) return void new Notice("Couldn't open the Bookspaces panel.");
  view.showBook(t.root, t.kind === "page" ? t.path : undefined);
}

/** Wire the "Reveal in Bookspaces" file-menu item and command. */
export function registerRevealInBookspace(plugin: Plugin, activate: () => Promise<BookShower | null>): void {
  const { app } = plugin;
  const targetFor = (file: TAbstractFile): RevealTarget | null => {
    if (file instanceof TFile && file.name === MANIFEST_NAME) return null; // the manifest is not a page
    const isFolder = file instanceof TFolder;
    const path = isFolder && file.isRoot() ? "" : file.path;
    return revealTarget(bookRoots(app), path, isFolder);
  };
  plugin.registerEvent(
    app.workspace.on("file-menu", (menu, file) => {
      const t = targetFor(file);
      if (!t) return;
      menu.addItem((i) =>
        i.setTitle("Reveal in Bookspaces").setIcon("book-open").onClick(() => void applyTarget(activate, t)),
      );
    }),
  );
  plugin.addCommand({
    id: "reveal-active-file",
    name: "Reveal active file in Bookspaces",
    callback: () => {
      const file = app.workspace.getActiveFile();
      const t = file && targetFor(file);
      if (!t) return void new Notice("The active file isn't in a bookspace.");
      void applyTarget(activate, t);
    },
  });
}
