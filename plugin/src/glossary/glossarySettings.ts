// The Glossary's settings for one app: filled by main.ts from data.json, updated by the settings
// tab, read by the index and views (which are built with only a leaf). Pure (no obsidian).

import { compilePatterns, defaultSettings, normalizeSettings, type Compiled, type GlossarySettings } from "./glossaryPatterns";

export class GlossarySettingsStore {
  private settings: GlossarySettings = defaultSettings();
  private compiledSet: Compiled = compilePatterns(this.settings);
  private listeners = new Set<() => void>();

  get(): GlossarySettings {
    return this.settings;
  }

  /** The effective patterns, their per-pattern errors and the key that identifies the set. */
  compiled(): Compiled {
    return this.compiledSet;
  }

  /** Replace the settings (anything is accepted: it is normalised). Listeners run only if the effective set changed. */
  set(raw: unknown): void {
    this.settings = normalizeSettings(raw);
    const before = this.compiledSet.key;
    this.compiledSet = compilePatterns(this.settings);
    if (before !== this.compiledSet.key) this.listeners.forEach((cb) => cb());
  }

  /** Call `cb` when the effective pattern set changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }
}

const stores = new WeakMap<object, GlossarySettingsStore>();

/** One settings holder per app. */
export function settingsFor(app: object): GlossarySettingsStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new GlossarySettingsStore()));
  return s;
}
