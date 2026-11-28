import type { App, EventRef, TAbstractFile, TFile } from "obsidian";
import { MANIFEST_NAME } from "./vaultIndex";

export interface VaultEventHandlers {
  /** The active file changed. */
  onFileOpen(file: TFile | null): void;
  refreshSoon(): void;
  /** The active leaf changed (a tab, or a sidebar view). */
  onLeafChange?(): void;
  /** Whether a page's metadata change alters a title on show. */
  titleChanged(file: TFile): boolean;
  /** Whether a page's metadata change adds or removes the Tags row. */
  tagsChanged(file: TFile): boolean;
  /** A vault file was created, modified, renamed (with its old path) or deleted. */
  fileChanged(kind: "create" | "modify" | "rename" | "delete", file: TAbstractFile, oldPath?: string): void;
  /** Obsidian finished indexing, so links can be resolved. */
  onResolved(): void;
}

/** Subscribe to the workspace, vault and metadata events the panel follows. */
export function registerVaultEvents(app: App, register: (ref: EventRef) => void, h: VaultEventHandlers): void {
  register(app.workspace.on("active-leaf-change", () => (h.onLeafChange?.(), h.refreshSoon()))); // the Glossary row follows the open page
  register(app.workspace.on("file-open", (file) => h.onFileOpen(file)));
  register(app.vault.on("create", (f) => (h.fileChanged("create", f), h.refreshSoon())));
  register(app.vault.on("delete", (f) => (h.fileChanged("delete", f), h.refreshSoon())));
  register(app.vault.on("rename", (f, old) => (h.fileChanged("rename", f, old), h.refreshSoon())));
  register(
    app.vault.on("modify", (f) => {
      h.fileChanged("modify", f);
      if (f.name === MANIFEST_NAME) h.refreshSoon();
    }),
  );
  register(
    app.metadataCache.on("changed", (f) => {
      const title = h.titleChanged(f);
      const tags = h.tagsChanged(f);
      if (title || tags) h.refreshSoon(); // no reveal or scroll
    }),
  );
  register(app.metadataCache.on("resolved", () => h.onResolved()));
}
