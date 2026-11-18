import { describe, expect, it } from "vitest";
import { loadLastRoot, loadToggleState, saveLastRoot, saveToggleState, type DeviceStorage } from "../../src/vault/deviceState";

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
    expect(s.data["bookspaces:last-root"]).toBe("Books/A");
    expect(loadLastRoot(s)).toBe("Books/A");
  });

  it("ignores a non-string last root", () => {
    expect(loadLastRoot(fakeStore({ "bookspaces:last-root": 5 }))).toBeNull();
  });

  it("saves {mode, keys} JSON per root and round-trips it", () => {
    const s = fakeStore();
    saveToggleState(s, "A", { mode: "collapsed", toggled: new Set(["x", "y"]) });
    expect(JSON.parse(s.data["bookspaces:toggled:A"] as string)).toEqual({ mode: "collapsed", keys: ["x", "y"] });
    const back = loadToggleState(s, "A");
    expect(back.mode).toBe("collapsed");
    expect([...back.toggled]).toEqual(["x", "y"]);
  });

  const empty = { mode: "expanded", toggled: new Set() };
  it("returns expanded with no flips for missing, partial or corrupt data", () => {
    expect(loadToggleState(fakeStore(), "A")).toEqual(empty);
    for (const raw of ["{}", "{nope", "null", "[]", '"x"', 5, '{"mode":"sideways","keys":["a"]}']) {
      expect(loadToggleState(fakeStore({ "bookspaces:toggled:A": raw }), "A")).toEqual(empty);
    }
  });

  it("migrates old {expand, keys} state to expanded with no flips (old keys are discarded)", () => {
    for (const expand of ["all", "2", null]) {
      const raw = JSON.stringify({ expand, keys: ["/a", "part:B"] });
      expect(loadToggleState(fakeStore({ "bookspaces:toggled:A": raw }), "A")).toEqual(empty);
    }
  });

  it("keeps only string keys of a new-format state", () => {
    const raw = JSON.stringify({ mode: "expanded", keys: ["a", 3, null] });
    expect([...loadToggleState(fakeStore({ "bookspaces:toggled:A": raw }), "A").toggled]).toEqual(["a"]);
    const noKeys = JSON.stringify({ mode: "collapsed" });
    expect(loadToggleState(fakeStore({ "bookspaces:toggled:A": noKeys }), "A")).toEqual({ mode: "collapsed", toggled: new Set() });
  });
});

import { loadLevel, saveLevel } from "../../src/vault/deviceState";
describe("level", () => {
  it("defaults to book and round-trips library", () => {
    const s = fakeStore();
    expect(loadLevel(s)).toBe("book");
    saveLevel(s, "library");
    expect(s.data["bookspaces:level"]).toBe("library");
    expect(loadLevel(s)).toBe("library");
    saveLevel(s, "book");
    expect(loadLevel(s)).toBe("book");
    expect(loadLevel(fakeStore({ "bookspaces:level": 7 }))).toBe("book");
  });
});
