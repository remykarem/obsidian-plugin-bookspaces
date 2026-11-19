import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { loadProgress, PROGRESS_KEY } from "../../src/progress/progressData";
import { ProgressStore, progressFor } from "../../src/progress/progressStore";
import { saveGlossarySettings } from "../../src/glossary/pluginData";
import { defaultSettings } from "../../src/glossary/glossaryPatterns";
import { Plugin } from "../helpers/obsidian";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("ProgressStore", () => {
  it("marks, unmarks and resets, notifying listeners", () => {
    const s = new ProgressStore();
    const seen = vi.fn();
    s.subscribe(seen);
    s.markRead("B", "B/a.md");
    s.markRead("B", "B/a.md"); // no change, no notification
    expect(seen).toHaveBeenCalledTimes(1);
    expect(s.isRead("B", "B/a.md")).toBe(true);
    s.markUnread("B", "B/a.md");
    expect(s.readPaths("B").size).toBe(0);
    s.markRead("B", "B/a.md");
    s.reset("B");
    expect(s.isRead("B", "B/a.md")).toBe(false);
  });

  it("debounces saves into one write of the latest state", async () => {
    const s = new ProgressStore();
    const persist = vi.fn(async () => {});
    s.bind(persist);
    s.markRead("B", "B/a.md");
    s.markRead("B", "B/b.md");
    await vi.advanceTimersByTimeAsync(500);
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith({ B: ["B/a.md", "B/b.md"] });
  });

  it("flush writes at once, and not twice", async () => {
    const s = new ProgressStore();
    const persist = vi.fn(async () => {});
    s.bind(persist);
    s.markRead("B", "B/a.md");
    await s.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("follows renames and deletes", () => {
    const s = new ProgressStore();
    s.markRead("B", "B/a.md");
    s.relocate("B", "C");
    expect(s.isRead("C", "C/a.md")).toBe(true);
    s.remove("C/a.md");
    expect(s.readPaths("C").size).toBe(0);
  });

  it("an external change replaces memory, unless a local save is waiting", () => {
    const s = new ProgressStore();
    const seen = vi.fn();
    s.subscribe(seen);
    expect(s.replaceFromData({ B: ["B/x.md"] })).toBe(true);
    expect(s.isRead("B", "B/x.md")).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    s.markRead("B", "B/y.md");
    expect(s.replaceFromData({})).toBe(false);
    expect(s.isRead("B", "B/y.md")).toBe(true);
  });
});

describe("progress in data.json", () => {
  it("loads, saves, and keeps the glossary keys", async () => {
    const host = new Plugin({}) as Plugin & { data: any };
    host.data = { glossary: { patterns: [] }, unknown: 7, [PROGRESS_KEY]: { B: ["B/a.md"] } };
    await loadProgress(host);
    const store = progressFor(host.app);
    expect(store.isRead("B", "B/a.md")).toBe(true);
    store.markRead("B", "B/b.md");
    await store.flush();
    await host.loadData();
    expect(host.data).toEqual({
      glossary: { patterns: [] },
      unknown: 7,
      [PROGRESS_KEY]: { B: ["B/a.md", "B/b.md"] },
    });
  });

  it("a glossary save and a progress save at the same time keep both", async () => {
    const host = new Plugin({}) as Plugin & { data: any };
    host.data = null;
    await loadProgress(host);
    const store = progressFor(host.app);
    store.markRead("B", "B/a.md");
    await Promise.all([saveGlossarySettings(host, defaultSettings()), store.flush()]);
    expect(host.data.progress).toEqual({ B: ["B/a.md"] });
    expect(host.data.glossary).toBeDefined();
  });

  it("an external reload brings in the new progress", async () => {
    const host = new Plugin({}) as Plugin & { data: any };
    host.data = { progress: { B: ["B/a.md"] } };
    await loadProgress(host);
    host.data = { progress: { B: ["B/z.md"] } }; // another device synced a new data.json
    await loadProgress(host);
    const s = progressFor(host.app);
    expect(s.isRead("B", "B/z.md")).toBe(true);
    expect(s.isRead("B", "B/a.md")).toBe(false);
  });

  it("corrupt data gives empty progress", async () => {
    const host = new Plugin({}) as Plugin & { data: any };
    host.data = { progress: "oops" };
    await loadProgress(host);
    expect(progressFor(host.app).readPaths("B").size).toBe(0);
  });
});
