// Whether the user deliberately closed the Page glossary tab on this device (the layout is per device, so the flag is
// device-local: localStorage, not the synced data.json).
//
// Obsidian also detaches every leaf of a plugin's views when the plugin unloads (reload, disable) and closes views when
// the window closes. Those closes are not the user's, so `onClose` does not dismiss at once: it waits a short grace
// and dismisses only if nothing marked the plugin as unloading meanwhile. The unloading mark is set by the earliest
// hooks we have (`plugin.onunload`, a `register` callback, `beforeunload`, the workspace `quit` event). Limit: if
// Obsidian detached the leaf and ran none of those hooks within the grace, a plugin unload would count as a close.

import type { App } from "obsidian";

/** Device-local key: "1" once the user closed the tab; the tab is then not put back until the settings button. */
export const LS_DISMISSED = "bookspaces-page-glossary-dismissed";
/** How long a close waits for an unload mark before it counts as the user's. */
export const UNLOAD_GRACE_MS = 250;

let unloading = false;

export function markUnloading(on = true): void {
  unloading = on;
}

export function isDismissed(app: App): boolean {
  return app.loadLocalStorage(LS_DISMISSED) === "1";
}

export function setDismissed(app: App, on: boolean): void {
  if (isDismissed(app) !== on) app.saveLocalStorage(LS_DISMISSED, on ? "1" : null);
}

/** A leaf of the view closed: remember it as the user's choice unless the plugin or the window is going away. */
export function noteClosed(app: App): void {
  if (unloading || !app.workspace.layoutReady) return;
  window.setTimeout(() => {
    if (!unloading && app.workspace.layoutReady) setDismissed(app, true);
  }, UNLOAD_GRACE_MS);
}
