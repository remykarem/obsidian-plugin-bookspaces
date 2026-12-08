// The Related pages settings for one app (global, not per book): filled from data.json, changed by the settings tab,
// read by the Related pages model. Pure (no obsidian).

/** How many related pages are shown: default, lowest, highest. */
export const DEFAULT_RELATED_PAGES = 3;
export const MIN_RELATED_PAGES = 1;
export const MAX_RELATED_PAGES = 20;
/** How many shared terms a row lists: 0 means all of them. */
export const DEFAULT_RELATED_TERMS = 0;
export const MAX_RELATED_TERMS = 50;
/** Whether each row shows its similarity score: default. */
export const DEFAULT_RELATED_SCORE = true;

export interface RelatedSettings {
  /** Related pages shown (1 to 20). */
  pages: number;
  /** Shared terms shown per page, rarest first (0 to 50; 0 shows all). */
  terms: number;
  /** Show the similarity score (a percentage) on each row. */
  score: boolean;
}

export const defaultRelated = (): RelatedSettings => ({ pages: DEFAULT_RELATED_PAGES, terms: DEFAULT_RELATED_TERMS, score: DEFAULT_RELATED_SCORE });

/** A whole number in [min, max]; anything else (missing, text, NaN, out of range) gives `dflt`. A float is rounded. */
export function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return dflt;
  const n = Math.round(v);
  return n < min || n > max ? dflt : n;
}

/** Make any value a valid setting. Never throws. */
export function cleanRelated(raw: unknown): RelatedSettings {
  const r = typeof raw === "object" && raw !== null ? (raw as { pages?: unknown; terms?: unknown; score?: unknown }) : {};
  return {
    pages: clampInt(r.pages, MIN_RELATED_PAGES, MAX_RELATED_PAGES, DEFAULT_RELATED_PAGES),
    terms: clampInt(r.terms, 0, MAX_RELATED_TERMS, DEFAULT_RELATED_TERMS),
    score: typeof r.score === "boolean" ? r.score : DEFAULT_RELATED_SCORE,
  };
}

/** The settings in a data.json value (`related` key); anything missing or mistyped gives the default. */
export function relatedFromData(raw: unknown): RelatedSettings {
  return cleanRelated(typeof raw === "object" && raw !== null ? (raw as { related?: unknown }).related : undefined);
}

export class RelatedSettingsStore {
  private settings = defaultRelated();
  private listeners = new Set<() => void>();

  get(): RelatedSettings {
    return this.settings;
  }

  /** Replace the settings (cleaned); listeners run only if a value changed. */
  set(next: unknown): void {
    const was = this.settings;
    this.settings = cleanRelated(next);
    if (was.pages !== this.settings.pages || was.terms !== this.settings.terms || was.score !== this.settings.score) [...this.listeners].forEach((cb) => cb());
  }

  /** Call `cb` when a value changed. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }
}

const stores = new WeakMap<object, RelatedSettingsStore>();

/** One settings holder per app. */
export function relatedSettingsFor(app: object): RelatedSettingsStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new RelatedSettingsStore()));
  return s;
}
