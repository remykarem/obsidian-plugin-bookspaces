import { describe, expect, it } from "vitest";
import { loadLastRoot, loadToggleState, saveLastRoot, saveToggleState, type DeviceStorage } from "../src/deviceState";

function fakeStore(initial: Record<string, unknown> = {}): DeviceStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    loadLocalStorage: (k) => (k in data ? data[k] : null),
    saveLocalStorage: (k, v) => void (data[k] = v),
  };
}

describe("deviceState", () => {
  it("round-trips the last root under the existing key", () => {
    const s = fakeStore();
    expect(loadLastRoot(s)).toBeNull();
    saveLastRoot(s, "Books/A");
    expect(s.data["syllabus:last-root"]).toBe("Books/A");
    expect(loadLastRoot(s)).toBe("Books/A");
  });

  it("ignores a non-string last root", () => {
    expect(loadLastRoot(fakeStore({ "syllabus:last-root": 5 }))).toBeNull();
  });

  it("saves toggles as {expand, keys} JSON per root", () => {
    const s = fakeStore();
    saveToggleState(s, "A", { expand: "all", toggled: new Set(["x", "y"]) });
    expect(JSON.parse(s.data["syllabus:toggled:A"] as string)).toEqual({ expand: "all", keys: ["x", "y"] });
    const back = loadToggleState(s, "A");
    expect(back.expand).toBe("all");
    expect([...back.toggled]).toEqual(["x", "y"]);
  });

  it("returns empty state for missing, partial or corrupt data", () => {
    expect(loadToggleState(fakeStore(), "A")).toEqual({ toggled: new Set(), expand: null });
    const partial = fakeStore({ "syllabus:toggled:A": "{}" });
    expect(loadToggleState(partial, "A")).toEqual({ toggled: new Set(), expand: null });
    const bad = fakeStore({ "syllabus:toggled:A": "{nope" });
    expect(loadToggleState(bad, "A")).toEqual({ toggled: new Set(), expand: null });
  });

  it("saves a null expand as null", () => {
    const s = fakeStore();
    saveToggleState(s, "", { expand: null, toggled: new Set() });
    expect(s.data["syllabus:toggled:"]).toBe('{"expand":null,"keys":[]}');
  });
});

import { loadLevel, saveLevel } from "../src/deviceState";
describe("level", () => {
  it("defaults to book and round-trips library", () => {
    const s = fakeStore();
    expect(loadLevel(s)).toBe("book");
    saveLevel(s, "library");
    expect(s.data["syllabus:level"]).toBe("library");
    expect(loadLevel(s)).toBe("library");
    saveLevel(s, "book");
    expect(loadLevel(s)).toBe("book");
    expect(loadLevel(fakeStore({ "syllabus:level": 7 }))).toBe("book");
  });
});
