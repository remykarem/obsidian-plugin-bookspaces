import { describe, expect, it, vi } from "vitest";
import { NavSettingsStore, navFromData } from "../../src/core/navSettings";

describe("navFromData", () => {
  it("is off unless data.json says true", () => {
    expect(navFromData(undefined)).toEqual({ pageCounts: false });
    expect(navFromData({ nav: { pageCounts: "yes" } })).toEqual({ pageCounts: false });
    expect(navFromData({ nav: { pageCounts: true } })).toEqual({ pageCounts: true });
  });
});

describe("NavSettingsStore", () => {
  it("notifies only when the value changed", () => {
    const s = new NavSettingsStore();
    const cb = vi.fn();
    s.subscribe(cb);
    s.set({ pageCounts: false });
    expect(cb).not.toHaveBeenCalled();
    s.set({ pageCounts: true });
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
