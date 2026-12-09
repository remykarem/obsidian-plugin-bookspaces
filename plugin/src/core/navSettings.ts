// Settings of the Bookspaces navigation (global, not per book): filled from data.json, changed by the settings tab,
// read when the Library is drawn. Pure (no obsidian).

export interface NavSettings {
  /** Show "N pages" under each Bookspace in the Library. */
  pageCounts: boolean;
}

export const defaultNav = (): NavSettings => ({ pageCounts: false });

/** The settings in a data.json value (`nav` key); anything missing or mistyped gives the default. */
export function navFromData(raw: unknown): NavSettings {
  const nav = typeof raw === "object" && raw !== null ? (raw as { nav?: unknown }).nav : undefined;
  const v = typeof nav === "object" && nav !== null ? (nav as { pageCounts?: unknown }).pageCounts : undefined;
  return { pageCounts: typeof v === "boolean" ? v : false };
}

export class NavSettingsStore {
  private settings = defaultNav();
  private listeners = new Set<() => void>();

  get(): NavSettings {
    return this.settings;
  }

  /** Replace the settings; listeners run only if a value changed. */
  set(next: NavSettings): void {
    const was = this.settings.pageCounts;
    this.settings = { pageCounts: !!next.pageCounts };
    if (was !== this.settings.pageCounts) [...this.listeners].forEach((cb) => cb());
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }
}

const stores = new WeakMap<object, NavSettingsStore>();

/** One settings holder per app. */
export function navSettingsFor(app: object): NavSettingsStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new NavSettingsStore()));
  return s;
}
