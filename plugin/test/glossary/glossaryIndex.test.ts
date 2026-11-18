import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import { GlossaryIndex } from "../../src/glossary/glossaryIndex";
import { settingsFor } from "../../src/glossary/glossarySettings";
import { FakeApp } from "../helpers/fakeApp";

beforeEach(() => vi.useFakeTimers());

function setup(n: number) {
  const files: Record<string, string> = {};
  for (let i = 0; i < n; i++) files[`b/p${i}.md`] = `A **term${i}** here.`;
  const app = new FakeApp(files);
  const idx = new GlossaryIndex(app as unknown as App);
  return { app, idx, pages: () => app.vault.getMarkdownFiles() };
}

describe("GlossaryIndex", () => {
  it("scans lazily in chunks (never all at once) and notifies once", async () => {
    const { idx, pages } = setup(30);
    const cb = vi.fn();
    idx.subscribe(cb);
    const first = idx.collect(pages());
    expect(first.loading).toBe(true);
    expect(first.terms.size).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(idx.scanned).toBeGreaterThan(0);
    expect(idx.scanned).toBeLessThan(30);
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(30);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(idx.collect(pages()).loading).toBe(false);
  });

  it("does not rescan unchanged files, only the modified one", async () => {
    const { app, idx, pages } = setup(5);
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(5);
    const f = pages()[2];
    await app.vault.modify(f, "A **changed** term.");
    idx.modified(f);
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(6);
    expect(idx.collect(pages()).terms.get(f.path)![0].term).toBe("changed");
  });

  it("a settings change rescans unchanged files; the same effective set does not", async () => {
    const files = { "b/p.md": "A **x** - the def. Tail." };
    const app = new FakeApp(files);
    const idx = new GlossaryIndex(app as unknown as App);
    const pages = () => app.vault.getMarkdownFiles();
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.collect(pages()).terms.get("b/p.md")![0].sentence).toBe("the def. Tail.");
    expect(idx.scanned).toBe(1);
    settingsFor(app).set({ useBuiltins: false });
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(2);
    expect(idx.collect(pages()).terms.get("b/p.md")![0].sentence).toBe("A x - the def.");
    settingsFor(app).set({ useBuiltins: false, patterns: [{ source: "(", enabled: true }] }); // invalid: same set
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(2);
  });

  it("a changed mtime is noticed even without an event", async () => {
    const { app, idx, pages } = setup(2);
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    await app.vault.modify(pages()[0], "A **other** one.");
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(3);
  });

  it("does not notify when an edit leaves the terms alone", async () => {
    const { app, idx, pages } = setup(1);
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    const cb = vi.fn();
    idx.subscribe(cb);
    await app.vault.modify(pages()[0], "\n\nA **term0** here.");
    idx.modified(pages()[0]);
    await vi.advanceTimersByTimeAsync(100);
    expect(cb).not.toHaveBeenCalled();
  });

  it("follows renames without rescanning and forgets deletions", async () => {
    const { app, idx, pages } = setup(2);
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    const f = pages()[0];
    const old = f.path;
    await app.vault.rename(f, "b/renamed.md");
    idx.moved(old, f.path);
    expect(idx.collect(pages()).terms.get("b/renamed.md")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.scanned).toBe(2);
    idx.removed("b/renamed.md");
    expect(idx.collect([]).terms.size).toBe(0);
  });

  it("an unreadable file counts as no terms and does not loop", async () => {
    const { app, idx, pages } = setup(1);
    app.vault.cachedRead = async () => { throw new Error("nope"); };
    idx.collect(pages());
    await vi.advanceTimersByTimeAsync(100);
    expect(idx.collect(pages())).toEqual({ terms: new Map([[pages()[0].path, []]]), loading: false });
  });
});
