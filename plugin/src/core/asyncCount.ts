// A count that takes an async read to work out, kept per book for a panel row: `get` answers at once with the
// last known number (null before the first) and, when stale, recounts in the background, calling `onChange` if it moved.

export class AsyncCount {
  private known = new Map<string, number>();
  private stale = new Set<string>();
  private running = new Set<string>();

  constructor(private onChange: () => void) {}

  /** The last known count for `key`, or null. A first call or a stale entry starts a recount with `compute`. */
  get(key: string, compute: () => Promise<number>): number | null {
    if ((!this.known.has(key) || this.stale.has(key)) && !this.running.has(key)) {
      this.running.add(key);
      this.stale.delete(key);
      void compute()
        .catch(() => this.known.get(key) ?? 0)
        .then((n) => {
          this.running.delete(key);
          const changed = this.known.get(key) !== n;
          this.known.set(key, n);
          if (this.stale.has(key)) this.get(key, compute); // changed while counting: go again
          if (changed) this.onChange();
        });
    }
    return this.known.get(key) ?? null;
  }

  /** Something in the book changed: recount on the next `get`. */
  invalidate(key: string): void {
    this.stale.add(key);
  }

  invalidateAll(): void {
    for (const k of this.known.keys()) this.stale.add(k);
  }
}

/** A panel row's title with its count in parentheses; no count (yet) shows the title alone. */
export function withCount(title: string, count: number | null): string {
  return count === null ? title : `${title} (${count})`;
}
