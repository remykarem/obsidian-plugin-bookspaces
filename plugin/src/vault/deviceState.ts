import type { CollapseMode } from "../core/modelTypes";

export type { CollapseMode };

/** The per-device storage Obsidian's App provides. */
export interface DeviceStorage {
  loadLocalStorage(key: string): unknown;
  saveLocalStorage(key: string, data: unknown): void;
}

export const LS_LAST_ROOT = "bookspaces:last-root";
export const lsToggled = (root: string) => `bookspaces:toggled:${root}`;

export interface ToggleState {
  mode: CollapseMode;
  /** Individual nodes flipped by hand relative to the mode. */
  toggled: Set<string>;
}

export function loadLastRoot(store: DeviceStorage): string | null {
  const saved = store.loadLocalStorage(LS_LAST_ROOT);
  return typeof saved === "string" ? saved : null;
}

export function saveLastRoot(store: DeviceStorage, root: string): void {
  store.saveLocalStorage(LS_LAST_ROOT, root);
}

const emptyState = (): ToggleState => ({ mode: "expanded", toggled: new Set() });

/**
 * Read a book's saved collapse state, stored as `{mode, keys}`. Missing, unreadable or
 * old-format state (`{expand, keys}`, no `mode`) yields mode "expanded" with no flips: the
 * old keys were relative to the retired `bookspaceExpand` option, so they are discarded.
 */
export function loadToggleState(store: DeviceStorage, root: string): ToggleState {
  try {
    const raw = store.loadLocalStorage(lsToggled(root));
    const saved = typeof raw === "string" ? (JSON.parse(raw) as { mode?: unknown; keys?: unknown }) : null;
    if (!saved || (saved.mode !== "expanded" && saved.mode !== "collapsed")) return emptyState();
    const keys = Array.isArray(saved.keys) ? saved.keys.filter((k) => typeof k === "string") : [];
    return { mode: saved.mode, toggled: new Set(keys) };
  } catch {
    return emptyState();
  }
}

export function saveToggleState(store: DeviceStorage, root: string, state: ToggleState): void {
  store.saveLocalStorage(lsToggled(root), JSON.stringify({ mode: state.mode, keys: [...state.toggled] }));
}

export const LS_LEVEL = "bookspaces:level";
export type Level = "library" | "book";

/** Which level the panel was last on. Anything unreadable means "book". */
export function loadLevel(store: DeviceStorage): Level {
  return store.loadLocalStorage(LS_LEVEL) === "library" ? "library" : "book";
}

export function saveLevel(store: DeviceStorage, level: Level): void {
  store.saveLocalStorage(LS_LEVEL, level);
}
