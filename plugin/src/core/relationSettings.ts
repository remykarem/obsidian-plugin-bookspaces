// The Relations settings (global, not per book): the user's lead-in templates per relation and whether the built-in patterns
// stay on. Filled from data.json (key `relations`), changed by the settings tab, read by the Relations model. Pure.

import { RELATION_TAGS, type RelationPatternConfig } from "./relations";

export type RelationSettings = RelationPatternConfig;

/** Templates kept per relation (more are dropped on load). */
export const TEMPLATES_MAX = 50;

export const defaultRelationSettings = (): RelationSettings => ({
  templates: { taxonomy: [], anatomy: [], example: [], property: [] },
  builtins: { taxonomy: true, anatomy: true, example: true, property: true },
});

/** Make any value valid settings. A wrong type gives the default for that part; a template that does not compile is kept as typed (the tab reports it, matching ignores it). Never throws. */
export function cleanRelationSettings(raw: unknown): RelationSettings {
  const out = defaultRelationSettings();
  const r = typeof raw === "object" && raw !== null ? (raw as { templates?: unknown; builtins?: unknown }) : {};
  const t = typeof r.templates === "object" && r.templates !== null ? (r.templates as Record<string, unknown>) : {};
  const b = typeof r.builtins === "object" && r.builtins !== null ? (r.builtins as Record<string, unknown>) : {};
  for (const tag of RELATION_TAGS) {
    const list = t[tag];
    if (Array.isArray(list)) out.templates[tag] = list.filter((x): x is string => typeof x === "string").slice(0, TEMPLATES_MAX);
    if (typeof b[tag] === "boolean") out.builtins[tag] = b[tag] as boolean;
  }
  return out;
}

/** The settings in a data.json value (`relations` key); anything missing or mistyped gives the default. */
export function relationSettingsFromData(raw: unknown): RelationSettings {
  return cleanRelationSettings(typeof raw === "object" && raw !== null ? (raw as { relations?: unknown }).relations : undefined);
}

const same = (a: RelationSettings, b: RelationSettings): boolean => JSON.stringify(a) === JSON.stringify(b);

export class RelationSettingsStore {
  private settings = defaultRelationSettings();
  private listeners = new Set<() => void>();

  get(): RelationSettings {
    return this.settings;
  }

  /** Replace the settings (cleaned); listeners run only if a value changed. */
  set(next: unknown): void {
    const was = this.settings;
    this.settings = cleanRelationSettings(next);
    if (!same(was, this.settings)) [...this.listeners].forEach((cb) => cb());
  }

  /** Call `cb` when a value changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }
}

const stores = new WeakMap<object, RelationSettingsStore>();

/** One settings holder per app. */
export function relationSettingsFor(app: object): RelationSettingsStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new RelationSettingsStore()));
  return s;
}
