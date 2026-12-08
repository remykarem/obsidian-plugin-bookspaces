// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetWorld } from "../helpers/panel";
import { FakeApp } from "../helpers/fakeApp";
import { Plugin } from "../helpers/obsidian";
import { RelatedSettingsStore, cleanRelated, defaultRelated, relatedFromData, relatedSettingsFor } from "../../src/core/relatedSettings";
import { loadRelatedSettings, saveRelatedSettings } from "../../src/settings/relatedData";
import { saveTermMarks } from "../../src/termMarks";
import { saveGlossarySettings } from "../../src/glossary/pluginData";
import { BookspacesSettingTab, type SettingsHost } from "../../src/settings/settingsTab";
import { RelatedUi } from "../../src/related/relatedUi";
import { makeWorld, rig } from "./world";

beforeEach(() => resetWorld());

describe("validation", () => {
  it("defaults are 3 pages and all terms", () => {
    expect(defaultRelated()).toEqual({ pages: 3, terms: 0, score: true });
  });
  it("missing, wrong type, odd data load as defaults and never throw", () => {
    for (const raw of [null, undefined, {}, [], "x", 5, { related: null }, { related: "no" }, { related: [] }, { related: {} }, { related: { pages: "5", terms: "2" } }, { related: { pages: NaN, terms: Infinity } }, { related: { pages: null, terms: {} } }]) {
      expect(relatedFromData(raw)).toEqual({ pages: 3, terms: 0, score: true });
    }
  });
  it("out of range values give the default, floats are rounded, bounds are allowed", () => {
    expect(cleanRelated({ pages: 0, terms: -1 })).toEqual({ pages: 3, terms: 0, score: true });
    expect(cleanRelated({ pages: 21, terms: 51 })).toEqual({ pages: 3, terms: 0, score: true });
    expect(cleanRelated({ pages: 1, terms: 50, score: true })).toEqual({ pages: 1, terms: 50, score: true });
    expect(cleanRelated({ pages: 20, terms: 0, score: true })).toEqual({ pages: 20, terms: 0, score: true });
    expect(cleanRelated({ pages: 4.4, terms: 2.6 })).toEqual({ pages: 4, terms: 3, score: true });
  });
  it("one bad value does not spoil the other", () => {
    expect(relatedFromData({ related: { pages: 7, terms: "x" } })).toEqual({ pages: 7, terms: 0, score: true });
  });
});

describe("store", () => {
  it("notifies only on a change and can unsubscribe", () => {
    const s = new RelatedSettingsStore();
    const cb = vi.fn();
    const off = s.subscribe(cb);
    s.set({ pages: 3, terms: 0, score: true });
    expect(cb).not.toHaveBeenCalled();
    s.set({ pages: 5, terms: 0 });
    s.set({ pages: 5, terms: 2 });
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    s.set({ pages: 6, terms: 2 });
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

function host(data: unknown = null) {
  const app = new FakeApp();
  const plugin = new Plugin(app);
  plugin.data = data;
  return { app, plugin };
}

describe("data.json", () => {
  it("old data without the key loads as defaults", async () => {
    const { app, plugin } = host({ termMarks: { enabled: false }, progress: {} });
    relatedSettingsFor(app).set({ pages: 9, terms: 9, score: false });
    await loadRelatedSettings(plugin as never);
    expect(relatedSettingsFor(app).get()).toEqual({ pages: 3, terms: 0, score: true });
  });
  it("loads a stored value", async () => {
    const { app, plugin } = host({ related: { pages: 6, terms: 2 } });
    await loadRelatedSettings(plugin as never);
    expect(relatedSettingsFor(app).get()).toEqual({ pages: 6, terms: 2, score: true });
  });
  it("saves under `related`, cleaned, keeping every other key and in turn with other writes", async () => {
    const { app, plugin } = host({ other: 1, termMarks: { enabled: false } });
    await Promise.all([
      saveRelatedSettings(plugin as never, { pages: 99, terms: 4, score: false }),
      saveTermMarks(plugin as never, { enabled: true }),
      saveGlossarySettings(plugin as never, { useBuiltins: true, patterns: [] } as never),
    ]);
    const d = plugin.data as Record<string, unknown>;
    expect(d.related).toEqual({ pages: 3, terms: 4, score: false });
    expect(d.other).toBe(1);
    expect(d.termMarks).toEqual({ enabled: true });
    expect(relatedSettingsFor(app).get()).toEqual({ pages: 3, terms: 4, score: false });
  });
});

describe("live re-render", () => {
  it("a setting change redraws without recounting or reading anything", async () => {
    const r = await rig(makeWorld());
    r.show("B/Cache.md");
    await r.finish();
    const ready = r.model.snapshotFor("B/Cache.md");
    expect(ready.kind).toBe("ready");
    const rows = (s: typeof ready) => (s.kind === "ready" ? s.rows : []);
    const before = rows(ready);
    expect(before.length).toBeGreaterThan(0);
    const readsBefore = r.reads.length;
    const cb = vi.fn();
    r.model.subscribe(cb);
    relatedSettingsFor(r.app).set({ pages: 1, terms: 1, score: true });
    await r.finish();
    expect(cb).toHaveBeenCalled();
    const after = rows(r.model.snapshotFor("B/Cache.md"));
    expect(after).toHaveLength(1);
    expect(after[0].shared).toHaveLength(1);
    expect(before[0].shared.slice(0, 1)).toEqual(after[0].shared);
    expect(r.reads.length).toBe(readsBefore);
    expect(r.model.indexedRoots).toEqual(["B"]);
    relatedSettingsFor(r.app).set({ pages: 20, terms: 0, score: true });
    expect(rows(r.model.snapshotFor("B/Cache.md"))).toEqual(before);
    expect(r.reads.length).toBe(readsBefore);
  });
});

describe("score setting", () => {
  it("defaults to true; missing or non-boolean becomes true; false is kept", () => {
    expect(defaultRelated().score).toBe(true);
    for (const v of [undefined, null, "false", 0, 1, {}, []]) expect(cleanRelated({ score: v }).score).toBe(true);
    expect(cleanRelated({ score: false }).score).toBe(false);
    expect(relatedFromData({ related: { pages: 5 } }).score).toBe(true);
    expect(relatedFromData({ related: { score: false } })).toEqual({ pages: 3, terms: 0, score: false });
  });
  it("a change of score alone notifies listeners", () => {
    const s = new RelatedSettingsStore();
    const cb = vi.fn();
    s.subscribe(cb);
    s.set({ score: false });
    expect(cb).toHaveBeenCalledTimes(1);
    s.set({ score: false });
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("toggling redraws open blocks live with no recount and no read", async () => {
    const r = await rig(makeWorld());
    r.show("B/Cache.md");
    await r.finish();
    const readsBefore = r.reads.length;
    const ui = new RelatedUi(r.app as never, r.model);
    const draw = () => {
      const h = document.createElement("div");
      ui.render(h, "B/Cache.md");
      return h.querySelectorAll(".bookspaces-related-score").length;
    };
    expect(draw()).toBeGreaterThan(0);
    const stamp = ui.stamp("B/Cache.md");
    const cb = vi.fn();
    r.model.subscribe(cb);
    relatedSettingsFor(r.app).set({ score: false });
    expect(cb).toHaveBeenCalled();
    expect(ui.stamp("B/Cache.md")).not.toBe(stamp);
    expect(draw()).toBe(0);
    relatedSettingsFor(r.app).set({ score: true });
    expect(draw()).toBeGreaterThan(0);
    expect(r.reads.length).toBe(readsBefore);
  });
});

describe("settings tab inputs", () => {
  const toggle = (t: BookspacesSettingTab) =>
    [...t.containerEl.querySelectorAll<HTMLElement>(".setting-item")].find((s) => s.querySelector(".setting-item-name")!.textContent === "Show similarity score")!;
  it("renders the score toggle (default on) and saves a change live and in data.json", async () => {
    const { app, plugin, t } = tab({ other: 1 });
    expect(t.containerEl.textContent).toContain("Show similarity score");
    const cb = toggle(t).querySelector("input")!;
    expect(cb.checked).toBe(true);
    cb.checked = false;
    cb.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect((plugin.data as { related?: unknown }).related).toEqual({ pages: 3, terms: 0, score: false }));
    expect(relatedSettingsFor(app).get().score).toBe(false);
    expect((plugin.data as { other: number }).other).toBe(1);
  });
  it("shows a stored off value", () => {
    const { t } = tab({ related: { score: false } });
    expect(toggle(t).querySelector("input")!.checked).toBe(false);
  });

  function tab(data: unknown = null) {
    const { app, plugin } = host(data);
    const p = plugin as Plugin & SettingsHost;
    p.saveGlossary = (g) => saveGlossarySettings(p as never, g);
    p.saveTermMarks = (s) => saveTermMarks(p as never, s);
    p.saveRelated = (s) => saveRelatedSettings(p as never, s);
    relatedSettingsFor(app).set(relatedFromData(data));
    const t = new BookspacesSettingTab(app as never, p);
    document.body.appendChild(t.containerEl);
    t.display();
    const input = (name: string) =>
      [...t.containerEl.querySelectorAll<HTMLElement>(".setting-item")].find((s) => s.querySelector(".setting-item-name")!.textContent === name)!.querySelector("input")!;
    return { app, plugin, t, input };
  }

  it("shows a Related pages section with both settings, their values and the note", () => {
    const { t, input } = tab({ related: { pages: 5, terms: 2 } });
    const text = t.containerEl.textContent!;
    expect(text).toContain("Related pages shown");
    expect(text).toContain("Shared terms shown per page");
    expect(text).toContain("0 shows all");
    expect(text).toContain("gear menu");
    expect(input("Related pages shown").value).toBe("5");
    expect(input("Shared terms shown per page").value).toBe("2");
    expect(input("Related pages shown").type).toBe("number");
  });

  it("defaults to 3 and 0 without stored data", () => {
    const { input } = tab();
    expect(input("Related pages shown").value).toBe("3");
    expect(input("Shared terms shown per page").value).toBe("0");
  });

  it("typing saves after the pause, live and in data.json", async () => {
    vi.useFakeTimers();
    try {
      const { app, plugin, input } = tab({ glossary: { useBuiltins: true, patterns: [] } });
      const el = input("Related pages shown");
      el.value = "7";
      el.dispatchEvent(new Event("input"));
      expect(relatedSettingsFor(app).get().pages).toBe(3);
      await vi.advanceTimersByTimeAsync(700);
      expect(relatedSettingsFor(app).get()).toEqual({ pages: 7, terms: 0, score: true });
      expect((plugin.data as { related: unknown }).related).toEqual({ pages: 7, terms: 0, score: true });
      expect((plugin.data as { glossary: unknown }).glossary).toEqual({ useBuiltins: true, patterns: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("an invalid number becomes the default and the box shows it; leaving the tab saves at once", async () => {
    const { app, t, input } = tab({ related: { pages: 5, terms: 4 } });
    const a = input("Related pages shown");
    a.value = "99";
    a.dispatchEvent(new Event("input"));
    const b = input("Shared terms shown per page");
    b.value = "";
    b.dispatchEvent(new Event("input"));
    t.hide();
    expect(a.value).toBe("3");
    expect(b.value).toBe("0");
    await vi.waitFor(() => expect(relatedSettingsFor(app).get()).toEqual({ pages: 3, terms: 0, score: true }));
  });
});
