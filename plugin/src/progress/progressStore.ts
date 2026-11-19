// Reading progress in memory, with a debounced save. One store per app (views are built with only a leaf).

import { dropPath, progressFromData, progressToData, relocateProgress, type Progress } from "./progressCore";

export type Persist = (data: Record<string, string[]>) => Promise<void>;

const SAVE_DELAY_MS = 1500;
const NONE: ReadonlySet<string> = new Set();

export class ProgressStore {
  private data: Progress = new Map();
  private persist: Persist | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();

  /** Where changes are written (data.json). Without it the store is memory only. */
  bind(persist: Persist): void {
    this.persist = persist;
  }

  readPaths(root: string): ReadonlySet<string> {
    return this.data.get(root) ?? NONE;
  }

  isRead(root: string, path: string): boolean {
    return this.readPaths(root).has(path);
  }

  markRead(root: string, path: string): void {
    if (this.isRead(root, path)) return;
    this.change(new Map(this.data).set(root, new Set([...this.readPaths(root), path])));
  }

  markUnread(root: string, path: string): void {
    if (!this.isRead(root, path)) return;
    const next = new Map(this.data);
    const rest = new Set(this.readPaths(root));
    rest.delete(path);
    rest.size ? next.set(root, rest) : next.delete(root);
    this.change(next);
  }

  /** Forget everything read in one book. */
  reset(root: string): void {
    if (!this.data.has(root)) return;
    const next = new Map(this.data);
    next.delete(root);
    this.change(next);
  }

  /** A file or folder was renamed or moved: follow it, including a book whose root folder moved. */
  relocate(from: string, to: string): void {
    const next = relocateProgress(this.data, from, to);
    if (next) this.change(next);
  }

  /** A file or folder was deleted. */
  remove(path: string): void {
    const next = dropPath(this.data, path);
    if (next) this.change(next);
  }

  /**
   * data.json changed outside this session. Unsaved local changes win (they are written next);
   * otherwise the file's progress replaces ours. Returns whether anything was replaced.
   */
  replaceFromData(raw: unknown): boolean {
    if (this.timer) return false;
    this.data = progressFromData(raw);
    this.listeners.forEach((cb) => cb());
    return true;
  }

  /** Call `cb` after any change. Returns the unsubscribe function. */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  /** Write now if a save is waiting (the plugin unloading). */
  flush(): Promise<void> {
    if (!this.timer) return Promise.resolve();
    clearTimeout(this.timer);
    this.timer = null;
    return this.persist ? this.persist(progressToData(this.data)) : Promise.resolve();
  }

  private change(next: Progress): void {
    this.data = next;
    this.listeners.forEach((cb) => cb());
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }
}

const stores = new WeakMap<object, ProgressStore>();

/** One progress store per app. */
export function progressFor(app: object): ProgressStore {
  let s = stores.get(app);
  if (!s) stores.set(app, (s = new ProgressStore()));
  return s;
}
