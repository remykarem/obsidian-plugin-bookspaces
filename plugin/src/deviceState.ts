/** The per-device storage Obsidian's App provides. */
export interface DeviceStorage {
  loadLocalStorage(key: string): unknown;
  saveLocalStorage(key: string, data: unknown): void;
}

export const LS_LAST_ROOT = "syllabus:last-root";
export const lsToggled = (root: string) => `syllabus:toggled:${root}`;

export interface ToggleState {
  toggled: Set<string>;
  /** The `syllabusExpand` value the toggles were saved against (null when unknown). */
  expand: string | null;
}

export function loadLastRoot(store: DeviceStorage): string | null {
  const saved = store.loadLocalStorage(LS_LAST_ROOT);
  return typeof saved === "string" ? saved : null;
}

export function saveLastRoot(store: DeviceStorage, root: string): void {
  store.saveLocalStorage(LS_LAST_ROOT, root);
}

/** Read a book's saved toggles; unreadable or missing state yields empty toggles. */
export function loadToggleState(store: DeviceStorage, root: string): ToggleState {
  try {
    const raw = store.loadLocalStorage(lsToggled(root));
    const saved = typeof raw === "string" ? (JSON.parse(raw) as { expand?: string; keys?: string[] }) : {};
    return { toggled: new Set(saved.keys ?? []), expand: saved.expand ?? null };
  } catch {
    return { toggled: new Set(), expand: null };
  }
}

export function saveToggleState(store: DeviceStorage, root: string, state: ToggleState): void {
  store.saveLocalStorage(lsToggled(root), JSON.stringify({ expand: state.expand, keys: [...state.toggled] }));
}

export const LS_LEVEL = "syllabus:level";
export type Level = "library" | "book";

/** Which level the panel was last on. Anything unreadable means "book". */
export function loadLevel(store: DeviceStorage): Level {
  return store.loadLocalStorage(LS_LEVEL) === "library" ? "library" : "book";
}

export function saveLevel(store: DeviceStorage, level: Level): void {
  store.saveLocalStorage(LS_LEVEL, level);
}
