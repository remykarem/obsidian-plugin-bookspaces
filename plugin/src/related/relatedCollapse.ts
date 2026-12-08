// Whether the Related pages block is collapsed: one flag per device (never in the vault or data.json).

import type { DeviceStorage } from "../vault/deviceState";

export const LS_RELATED_COLLAPSED = "bookspaces:related-collapsed";

/** Open unless this device saved "collapsed"; anything unreadable means open. */
export function loadCollapsed(store: DeviceStorage): boolean {
  try {
    return store.loadLocalStorage(LS_RELATED_COLLAPSED) === true;
  } catch {
    return false;
  }
}

export function saveCollapsed(store: DeviceStorage, collapsed: boolean): void {
  try {
    store.saveLocalStorage(LS_RELATED_COLLAPSED, collapsed);
  } catch {
    // storage unavailable: the block simply starts open next time
  }
}
