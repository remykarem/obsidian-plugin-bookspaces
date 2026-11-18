import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({
  Notice: class {},
  Modal: class {},
  Setting: class {},
  SuggestModal: class {},
  FuzzySuggestModal: class {},
  TFolder: class {},
}));

import { describeAt, matchesExpect } from "../../src/edits/guardedWrite";
import { firstFreeName, isInsideRoot, join } from "../../src/bookCreation/pageCreation";

describe("pageCreation helpers", () => {
  it("joins paths", () => {
    expect(join("", "a.md")).toBe("a.md");
    expect(join("x", "a.md")).toBe("x/a.md");
  });
  it("picks the first free name, case-insensitively when the predicate is", () => {
    const taken = new Set(["x/a.md", "x/a 2.md"]);
    const isTaken = (p: string) => taken.has(p.toLowerCase());
    expect(firstFreeName(isTaken, "x", "A.md")).toBe("A 3.md");
    expect(firstFreeName(isTaken, "y", "a.md")).toBe("a.md");
  });
  it("checks root containment", () => {
    expect(isInsideRoot("anything", "")).toBe(true);
    expect(isInsideRoot("Book", "Book")).toBe(true);
    expect(isInsideRoot("Book/sub", "Book")).toBe(true);
    expect(isInsideRoot("Bookshelf", "Book")).toBe(false);
  });
});

describe("matchesExpect", () => {
  it("compares type, title and raw", () => {
    const now = { type: "entry" as const, title: "T", raw: "- T" };
    expect(matchesExpect(now, { type: "entry", title: "T", raw: "- T" })).toBe(true);
    expect(matchesExpect(now, { type: "entry" })).toBe(true);
    expect(matchesExpect(now, { type: "part" })).toBe(false);
    expect(matchesExpect(now, { type: "entry", title: "U" })).toBe(false);
    expect(matchesExpect(now, { type: "entry", raw: "-  T" })).toBe(false);
    expect(matchesExpect(null, { type: "entry" })).toBe(false);
  });
  it("describeAt finds an entry line", () => {
    expect(describeAt("# P\n- A\n", 1)?.type).toBe("entry");
    expect(describeAt("# P\n- A\n", 5)).toBeNull();
  });
});
