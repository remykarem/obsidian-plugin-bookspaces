import { beforeEach, describe, expect, it, vi } from "vitest";
import { BATCH_PAGES, BookCounts, type PageRef } from "../../src/related/relatedCounts";
import { buildTermList } from "../../src/core/relatedTerms";
import { fakeScheduler } from "./fakeScheduler";

beforeEach(() => void vi.useFakeTimers());

const list = (...terms: string[]) => buildTermList(terms.map((term) => ({ term })));
const pagesOf = (n: number, sig = "1"): PageRef[] => Array.from({ length: n }, (_, i) => ({ path: `p${i}.md`, sig }));

function setup(texts: Record<string, string> = {}) {
  const sch = fakeScheduler();
  const read = vi.fn(async (p: string) => texts[p] ?? "cache and cache");
  const changed = vi.fn();
  const counts = new BookCounts(read, sch.schedule, changed);
  return { sch, read, changed, counts };
}

describe("BookCounts", () => {
  it("counts in batches of BATCH_PAGES, one tick each, and reports progress after each", async () => {
    const t = setup();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(45));
    expect(BATCH_PAGES).toBe(20);
    expect(t.counts.progress).toEqual({ done: 0, total: 45 });
    expect(t.counts.complete).toBe(false);
    expect(t.sch.queue).toHaveLength(1);
    await t.sch.step();
    expect(t.counts.progress).toEqual({ done: 20, total: 45 });
    expect(t.changed).toHaveBeenCalledTimes(1);
    await t.sch.step();
    expect(t.counts.progress).toEqual({ done: 40, total: 45 });
    expect(t.counts.complete).toBe(false);
    await t.sch.step();
    expect(t.counts.progress).toEqual({ done: 45, total: 45 });
    expect(t.counts.complete).toBe(true);
    expect(t.changed).toHaveBeenCalledTimes(3);
    expect(t.sch.queue).toHaveLength(0);
    expect(Object.fromEntries(t.counts.countsOf("p3.md")!)).toEqual({ cache: 2 });
  });

  it("does not start before it has a term list, nor read when the list is empty of work", async () => {
    const t = setup();
    t.counts.sync(pagesOf(3));
    expect(t.sch.queue).toHaveLength(0);
    expect(t.read).not.toHaveBeenCalled();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(3));
    await t.sch.drain();
    expect(t.read).toHaveBeenCalledTimes(3);
  });

  it("recounts only a page whose signature changed, keeping its old counts meanwhile", async () => {
    const t = setup();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(3));
    await t.sch.drain();
    t.read.mockClear();
    t.counts.sync(pagesOf(3));
    expect(t.sch.queue).toHaveLength(0);
    const next = pagesOf(3);
    next[1] = { path: "p1.md", sig: "2" };
    t.counts.sync(next);
    expect(t.counts.complete).toBe(true);
    expect(t.counts.countsOf("p1.md")).toBeDefined();
    await t.sch.drain();
    expect(t.read.mock.calls).toEqual([["p1.md"]]);
  });

  it("a new term list discards every count and recounts", async () => {
    const t = setup();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(3));
    await t.sch.drain();
    t.counts.setTerms(list("cache")); // same signature: nothing changes
    expect(t.counts.complete).toBe(true);
    t.counts.setTerms(list("cache", "router"));
    expect(t.counts.complete).toBe(false);
    expect(t.counts.progress.done).toBe(0);
    t.read.mockClear();
    t.counts.sync(pagesOf(3));
    await t.sch.drain();
    expect(t.read).toHaveBeenCalledTimes(3);
    expect(t.counts.complete).toBe(true);
  });

  it("drops the results of a batch whose term list changed while it was reading", async () => {
    const t = setup();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(2));
    t.sch.queue[0].cb(); // the tick starts, its first read is pending
    t.counts.setTerms(list("router"));
    t.counts.sync(pagesOf(2));
    await vi.advanceTimersByTimeAsync(0);
    await t.sch.drain();
    expect(Object.fromEntries(t.counts.countsOf("p0.md")!)).toEqual({}); // counted with the new list ("router" is not in the text)
    expect(t.counts.complete).toBe(true);
  });

  it("follows a move (counts kept, no read) and a removal", async () => {
    const t = setup();
    t.counts.setTerms(list("cache"));
    t.counts.sync(pagesOf(2));
    await t.sch.drain();
    t.read.mockClear();
    t.counts.moved("p0.md", "q.md");
    t.counts.sync([{ path: "q.md", sig: "1" }, { path: "p1.md", sig: "1" }]);
    expect(t.sch.queue).toHaveLength(0);
    expect(t.counts.complete).toBe(true);
    t.counts.removed("p1.md");
    expect(t.counts.countsOf("p1.md")).toBeUndefined();
    expect(t.read).not.toHaveBeenCalled();
  });

  it("an unreadable page counts as empty; dispose stops everything", async () => {
    const sch = fakeScheduler();
    const counts = new BookCounts(async () => { throw new Error("gone"); }, sch.schedule, () => {});
    counts.setTerms(list("cache"));
    counts.sync(pagesOf(1));
    await sch.drain();
    expect(counts.countsOf("p0.md")!.size).toBe(0);
    counts.dispose();
    counts.sync(pagesOf(3));
    expect(sch.queue).toHaveLength(0);
  });
});
