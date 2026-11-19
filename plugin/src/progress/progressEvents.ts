// Keep progress in step with the vault: renamed or moved pages and folders follow, deleted ones are dropped.

import type { App, EventRef } from "obsidian";
import { progressFor } from "./progressStore";

export function registerProgressEvents(app: App, register: (ref: EventRef) => void): void {
  const store = progressFor(app);
  register(app.vault.on("rename", (f, old) => store.relocate(old, f.path)));
  register(app.vault.on("delete", (f) => store.remove(f.path)));
}
