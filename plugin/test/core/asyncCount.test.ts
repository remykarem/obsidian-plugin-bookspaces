import { describe, expect, it, vi } from "vitest";
import { AsyncCount, withCount } from "../../src/core/asyncCount";

describe("withCount", () => {
  it("puts the count in parentheses, or leaves the title alone while unknown", () => {
    expect(withCount("Quotes", 3)).toBe("Quotes (3)");
    expect(withCount("Quotes", 0)).toBe("Quotes (0)");
    expect(withCount("Quotes", null)).toBe("Quotes");
  });
});

describe("AsyncCount", () => {
  it("answers null first, then the count, and signals once it arrives", async () => {
    const onChange = vi.fn();
    const c = new AsyncCount(onChange);
    const compute = vi.fn(async () => 5);
    expect(c.get("a", compute)).toBeNull();
    await Promise.resolve(); await Promise.resolve();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(c.get("a", compute)).toBe(5);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("recounts after invalidation, signalling only when the number moved", async () => {
    const onChange = vi.fn();
    const c = new AsyncCount(onChange);
    let n = 2;
    const compute = async () => n;
    c.get("a", compute);
    await new Promise((r) => setTimeout(r));
    c.invalidateAll();
    c.get("a", compute); // same number: no signal
    await new Promise((r) => setTimeout(r));
    expect(onChange).toHaveBeenCalledTimes(1);
    n = 3;
    c.invalidate("a");
    c.get("a", compute);
    await new Promise((r) => setTimeout(r));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(c.get("a", compute)).toBe(3);
  });
});
