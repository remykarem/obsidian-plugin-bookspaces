import { describe, expect, it } from "vitest";
import {
  BUILTINS, BUILTIN_COMPILED, PATTERN_COUNT_MAX, PATTERN_MAX, compilePatterns, compileSource, defaultSettings,
  glossaryFromData, normalizeSettings, patternsKey, type GlossarySettings,
} from "../../src/glossary/glossaryPatterns";
import { GlossarySettingsStore } from "../../src/glossary/glossarySettings";
import { loadPluginData, saveGlossarySettings, type DataHost } from "../../src/glossary/pluginData";
import { settingsFor } from "../../src/glossary/glossarySettings";
import { isSlow, probesOf } from "../../src/glossary/patternProbe";

const user = (...s: string[]): GlossarySettings => ({ useBuiltins: true, patterns: s.map((source) => ({ source, enabled: true })) });
const OK = "^\\*\\*(?<term>.+?)\\*\\*\\s*[—–-]\\s*(?<def>.+)$";

describe("compileSource", () => {
  it("accepts the documented example", () => {
    expect("re" in compileSource(OK)).toBe(true);
  });
  it("reports a syntax error", () => {
    const r = compileSource("(?<term>a)(?<def>b");
    expect(r).toMatchObject({ error: expect.stringContaining("Syntax error") });
  });
  it("reports missing named groups", () => {
    expect(compileSource("(?<term>a)")).toEqual({ error: "Missing named group: (?<def>…)." });
    expect(compileSource("(?<def>a)")).toEqual({ error: "Missing named group: (?<term>…)." });
    expect(compileSource("a(b)")).toEqual({ error: "Missing named groups: (?<term>…) and (?<def>…)." });
  });
  it("is not fooled by an escaped group syntax", () => {
    expect("error" in compileSource("\\(\\?<term>a\\)(?<def>b)")).toBe(true); // an escaped, literal "(?<term>"
  });
  it("rejects an empty pattern and one over the limit", () => {
    expect(compileSource("  ")).toEqual({ error: "Empty pattern." });
    const long = "(?<term>a)(?<def>b)" + "x".repeat(PATTERN_MAX);
    expect(compileSource(long)).toMatchObject({ error: expect.stringContaining("Too long") });
  });
  it("only the u flag: u-mode rules apply (an identity escape is a syntax error)", () => {
    expect("error" in compileSource("(?<term>a)\\-(?<def>b)")).toBe(true);
  });
});

describe("compilePatterns", () => {
  it("lists enabled valid user patterns first, then built-ins", () => {
    const c = compilePatterns(user(OK));
    expect(c.compiled.map((p) => p.builtin)).toEqual([false, true, true, true, true, true]);
    expect(c.errors).toEqual([null]);
  });
  it("built-ins off leaves only user patterns", () => {
    const c = compilePatterns({ ...user(OK), useBuiltins: false });
    expect(c.compiled).toHaveLength(1);
  });
  it("flags invalid ones per pattern and leaves them out", () => {
    const c = compilePatterns(user("(", OK, "x"));
    expect(c.errors.map((e) => e !== null)).toEqual([true, false, true]);
    expect(c.compiled.filter((p) => !p.builtin)).toHaveLength(1);
  });
  it("a disabled pattern is validated but not used", () => {
    const c = compilePatterns({ useBuiltins: false, patterns: [{ source: "(", enabled: false }, { source: OK, enabled: false }] });
    expect(c.compiled).toEqual([]);
    expect(c.errors[0]).not.toBeNull();
    expect(c.errors[1]).toBeNull();
  });
  it("all built-ins compile and carry the term and def groups", () => {
    expect(BUILTIN_COMPILED).toHaveLength(BUILTINS.length);
    for (const p of BUILTIN_COMPILED) expect(p.re.flags).toContain("u");
  });
});

describe("patternsKey", () => {
  it("changes with the effective set and only with it", () => {
    const a = compilePatterns(defaultSettings()).key;
    const b = compilePatterns(user(OK)).key;
    const c = compilePatterns({ ...user(OK), useBuiltins: false }).key;
    expect(new Set([a, b, c]).size).toBe(3);
    expect(compilePatterns(user(OK)).key).toBe(b);
    expect(compilePatterns(user(OK, "(")).key).toBe(b); // an invalid pattern is not in the set
    expect(compilePatterns({ ...user(OK), patterns: [{ source: OK, enabled: false }] }).key).toBe(a);
    expect(patternsKey(compilePatterns(user(OK)).compiled)).toBe(b);
  });
  it("order matters", () => {
    const x = "(?<term>a)(?<def>b)";
    expect(compilePatterns(user(x, OK)).key).not.toBe(compilePatterns(user(OK, x)).key);
  });
});

describe("normalizeSettings: defensive loading", () => {
  const dflt = defaultSettings();
  it("missing or non-object data gives the defaults", () => {
    for (const raw of [undefined, null, 5, "x", [], true]) expect(normalizeSettings(raw)).toEqual(dflt);
  });
  it("fills missing fields", () => {
    expect(normalizeSettings({})).toEqual(dflt);
    expect(normalizeSettings({ useBuiltins: false })).toEqual({ useBuiltins: false, patterns: [] });
  });
  it("ignores fields of the wrong type", () => {
    expect(normalizeSettings({ useBuiltins: "no", patterns: "x" })).toEqual(dflt);
    expect(normalizeSettings({ patterns: [1, null, {}, { source: 5 }, [], { source: "a", enabled: "yes" }] }).patterns).toEqual([
      { source: "a", enabled: true },
    ]);
  });
  it("accepts bare strings (an older shape) as enabled patterns", () => {
    expect(normalizeSettings({ patterns: ["a", { source: "b", enabled: false }] }).patterns).toEqual([
      { source: "a", enabled: true },
      { source: "b", enabled: false },
    ]);
  });
  it("caps the number of patterns", () => {
    const many = Array.from({ length: PATTERN_COUNT_MAX + 50 }, () => "x");
    expect(normalizeSettings({ patterns: many }).patterns).toHaveLength(PATTERN_COUNT_MAX);
  });
  it("reads the glossary key of data.json", () => {
    expect(glossaryFromData({ glossary: { useBuiltins: false }, other: 1 }).useBuiltins).toBe(false);
    expect(glossaryFromData("junk")).toEqual(dflt);
  });
});

describe("settings holder and data.json", () => {
  it("notifies only when the effective set changes", () => {
    const s = new GlossarySettingsStore();
    let n = 0;
    const off = s.subscribe(() => n++);
    s.set({ patterns: [{ source: OK, enabled: true }] });
    s.set({ patterns: [{ source: OK, enabled: true }] });
    s.set({ patterns: [{ source: OK, enabled: true }], useBuiltins: true });
    expect(n).toBe(1);
    s.set("junk");
    expect(n).toBe(2);
    off();
    s.set({ useBuiltins: false });
    expect(n).toBe(2);
  });
  function host(data: unknown): DataHost & { data: unknown } {
    const h = { app: {}, data, loadData: async () => h.data, saveData: async (d: unknown) => void (h.data = d) };
    return h;
  }
  it("loads, survives corrupt data and a throwing loadData, and keeps other keys when saving", async () => {
    const h = host({ glossary: { patterns: [{ source: OK, enabled: true }] }, other: 1 });
    await loadPluginData(h);
    expect(settingsFor(h.app).get().patterns).toHaveLength(1);
    await saveGlossarySettings(h, { useBuiltins: false, patterns: [] });
    expect(h.data).toEqual({ glossary: { useBuiltins: false, patterns: [] }, other: 1 });
    const bad = host(12);
    await loadPluginData(bad);
    expect(settingsFor(bad.app).get()).toEqual(defaultSettings());
    const thrower = { ...host(null), loadData: async () => { throw new Error("x"); } };
    await loadPluginData(thrower);
    expect(settingsFor(thrower.app).get()).toEqual(defaultSettings());
  });
});

describe("slow-pattern probe", () => {
  it("passes a harmless pattern", () => {
    expect(isSlow(compileSource(OK) && (compileSource(OK) as { re: RegExp }).re)).toBe(false);
  });
  it("flags a pattern when one match exceeds the limit (injected clock)", () => {
    let t = 0;
    const re = /a/u;
    expect(isSlow(re, () => (t += 100))).toBe(true);
  });
  /** A clock whose k-th measured interval lasts `durations[k]` (the rest last 1 ms). */
  const clockOf = (durations: number[]) => {
    let calls = 0;
    let base = 0;
    return () => {
      const k = Math.floor(calls++ / 2);
      if (calls % 2 === 1) return base;
      return (base += durations[k] ?? 1);
    };
  };
  it("flags steep growth on the small ladder, below the limit", () => {
    expect(isSlow(/a/u, clockOf([0.5, 4]))).toBe(true);
    expect(isSlow(/a/u, clockOf([1, 1, 1, 1]))).toBe(false);
    expect(isSlow(/a/u, clockOf([1, 2, 3, 4]))).toBe(false); // gradual growth is fine
  });
  it("probes are bounded in size", () => {
    for (const n of [16, 1000]) for (const p of probesOf(n)) expect(p.length).toBeLessThan(n * 2 + 10);
  });
});
