// The term-marks setting for one app: filled from data.json, changed by the settings tab, read by
// the editor and reading-view marks (which are built without the plugin). Pure (no obsidian).

export interface TermMarksSettings {
  /** Underline glossary terms in pages. */
  enabled: boolean;
}

export const defaultTermMarks = (): TermMarksSettings => ({ enabled: true });

/** The settings in a data.json value (`termMarks` key); anything missing or mistyped gives the default. */
export function termMarksFromData(raw: unknown): TermMarksSettings {
  const tm = typeof raw === "object" && raw !== null ? (raw as { termMarks?: unknown }).termMarks : undefined;
  const enabled = typeof tm === "object" && tm !== null ? (tm as { enabled?: unknown }).enabled : undefined;
  return { enabled: typeof enabled === "boolean" ? enabled : true };
}

export class TermMarksStore {
  private settings = defaultTermMarks();
  private listeners = new Set<() => void>();

  get(): TermMarksSettings {
    return this.settings;
  }
  get enabled(): boolean {
    return this.settings.enabled;
  }

  /** Replace the settings; listeners run only if `enabled` changed. */
  set(next: TermMarksSettings): void {
    const was = this.settings.enabled;
    this.settings = { enabled: !!next.enabled };
    if (was !== this.settings.enabled) this.listeners.forEach((cb) => cb());
  }

  /** Call `cb` when `enabled` changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }
}

const stores = new WeakMap<object, TermMarksStore>();

/** One settings holder per app. */
export function termMarksFor(app: object): TermMarksStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new TermMarksStore()));
  return s;
}
