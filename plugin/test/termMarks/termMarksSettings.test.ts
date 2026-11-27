// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { glossaryFromData } from "../../src/glossary/glossaryPatterns";
import { loadPluginData, saveGlossarySettings } from "../../src/glossary/pluginData";
import { settingsFor } from "../../src/glossary/glossarySettings";
import { BookspacesSettingTab, type SettingsHost } from "../../src/settings/settingsTab";
import { loadTermMarks, saveTermMarks } from "../../src/termMarks";
import { TermMarksStore, termMarksFor, termMarksFromData } from "../../src/termMarks/termMarksSettings";
import { FakeApp } from "../helpers/fakeApp";
import { Plugin } from "../helpers/obsidian";

describe("termMarksFromData", () => {
  it("defaults to on", () => {
    for (const raw of [null, undefined, {}, [], "x", { termMarks: null }, { termMarks: {} }, { termMarks: { enabled: "no" } }]) {
      expect(termMarksFromData(raw)).toEqual({ enabled: true });
    }
  });
  it("reads a stored boolean", () => {
    expect(termMarksFromData({ termMarks: { enabled: false } })).toEqual({ enabled: false });
    expect(termMarksFromData({ termMarks: { enabled: true } })).toEqual({ enabled: true });
  });
});

describe("TermMarksStore", () => {
  it("notifies only when enabled changes, and can unsubscribe", () => {
    const s = new TermMarksStore();
    const cb = vi.fn();
    const off = s.subscribe(cb);
    s.set({ enabled: true });
    expect(cb).not.toHaveBeenCalled();
    s.set({ enabled: false });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(s.enabled).toBe(false);
    off();
    s.set({ enabled: true });
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

function host(data: unknown = null) {
  const app = new FakeApp();
  const plugin = new Plugin(app);
  plugin.data = data;
  return { app, plugin };
}

describe("loading and saving data.json", () => {
  it("loads missing or corrupt data as on", async () => {
    for (const bad of [null, "junk", [1]]) {
      const { app, plugin } = host(bad);
      termMarksFor(app).set({ enabled: false });
      await loadTermMarks(plugin as never);
      expect(termMarksFor(app).enabled).toBe(true);
    }
  });

  it("saves under the termMarks key and keeps every other key, including the glossary patterns", async () => {
    const glossary = { useBuiltins: false, patterns: [{ source: "(?<term>a)(?<def>b)", enabled: true }] };
    const { app, plugin } = host({ glossary, progress: { Guide: ["Guide/Intro.md"] }, other: 1 });
    await saveTermMarks(plugin as never, { enabled: false });
    expect(plugin.data).toEqual({ glossary, progress: { Guide: ["Guide/Intro.md"] }, other: 1, termMarks: { enabled: false } });
    expect(termMarksFor(app).enabled).toBe(false);
  });

  it("saving the glossary patterns keeps termMarks, and the two writes run in turn", async () => {
    const { plugin } = host({ termMarks: { enabled: false } });
    await Promise.all([saveGlossarySettings(plugin as never, glossaryFromData(null)), saveTermMarks(plugin as never, { enabled: true })]);
    const d = plugin.data as { termMarks: unknown; glossary: unknown };
    expect(d.termMarks).toEqual({ enabled: true });
    expect(d.glossary).toBeDefined();
  });

  it("an external change to data.json is picked up by a reload", async () => {
    const { app, plugin } = host({ termMarks: { enabled: true } });
    await loadTermMarks(plugin as never);
    const cb = vi.fn();
    termMarksFor(app).subscribe(cb);
    plugin.data = { termMarks: { enabled: false }, glossary: { useBuiltins: false } };
    await Promise.all([loadPluginData(plugin as never), loadTermMarks(plugin as never)]);
    expect(termMarksFor(app).enabled).toBe(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(settingsFor(app).get().useBuiltins).toBe(false);
  });
});

describe("settings tab toggle", () => {
  function tab(data: unknown = null) {
    const { app, plugin } = host(data);
    const p = plugin as Plugin & SettingsHost;
    p.saveGlossary = (g) => saveGlossarySettings(p as never, g);
    p.saveTermMarks = (s) => saveTermMarks(p as never, s);
    termMarksFor(app).set(termMarksFromData(data));
    const t = new BookspacesSettingTab(app as never, p);
    document.body.appendChild(t.containerEl);
    t.display();
    const toggle = () => [...t.containerEl.querySelectorAll<HTMLElement>(".setting-item")].find((s) => s.textContent!.includes("Underline glossary terms"))!;
    return { app, plugin, t, toggle };
  }

  it("shows the setting before the glossary patterns, on by default", () => {
    const { t, toggle } = tab();
    expect(toggle()).toBeDefined();
    const text = t.containerEl.textContent!;
    expect(text.indexOf("Underline glossary terms")).toBeLessThan(text.indexOf("Glossary definition patterns"));
    expect(toggle().querySelector("input")?.checked ?? toggle().querySelector(".checkbox-container")?.classList.contains("is-enabled")).toBe(true);
  });

  it("toggling saves to data.json and updates the live setting", async () => {
    const { app, plugin, toggle } = tab({ glossary: { useBuiltins: true, patterns: [] } });
    const box = toggle().querySelector("input") ?? toggle().querySelector(".checkbox-container")!;
    (box as HTMLElement).click();
    await vi.waitFor(() => expect(termMarksFor(app).enabled).toBe(false));
    await vi.waitFor(() => expect((plugin.data as { termMarks?: unknown }).termMarks).toEqual({ enabled: false }));
    expect((plugin.data as { glossary: unknown }).glossary).toEqual({ useBuiltins: true, patterns: [] });
  });
});
