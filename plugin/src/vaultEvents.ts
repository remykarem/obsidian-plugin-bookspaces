import type { App, EventRef, TFile } from "obsidian";
import { MANIFEST_NAME } from "./vaultIndex";

export interface VaultEventHandlers {
  /** The active file changed. */
  onFileOpen(file: TFile | null): void;
  refreshSoon(): void;
  /** Whether a page's metadata change alters a title on show. */
  titleChanged(file: TFile): boolean;
  /** Obsidian finished indexing, so links can be resolved. */
  onResolved(): void;
}

/** Subscribe to the workspace, vault and metadata events the panel follows. */
export function registerVaultEvents(app: App, register: (ref: EventRef) => void, h: VaultEventHandlers): void {
  register(app.workspace.on("file-open", (file) => h.onFileOpen(file)));
  register(app.vault.on("create", () => h.refreshSoon()));
  register(app.vault.on("delete", () => h.refreshSoon()));
  register(app.vault.on("rename", () => h.refreshSoon()));
  register(
    app.vault.on("modify", (f) => {
      if (f.name === MANIFEST_NAME) h.refreshSoon();
    }),
  );
  register(
    app.metadataCache.on("changed", (f) => {
      if (h.titleChanged(f)) h.refreshSoon(); // no reveal or scroll
    }),
  );
  register(app.metadataCache.on("resolved", () => h.onResolved()));
}
