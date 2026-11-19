import { describe, expect, it } from "vitest";
import {
  bookProgress,
  dropPath,
  progressFromData,
  progressToData,
  relocatePath,
  relocateProgress,
  type Progress,
} from "../../src/progress/progressCore";

const prog = (o: Record<string, string[]>): Progress => progressFromData(o);
const plain = (p: Progress | null) => (p ? progressToData(p) : null);

describe("bookProgress", () => {
  const pages = new Set(["a", "b", "c", "d"]);
  it("counts read pages among the real ones and floors the percent", () => {
    expect(bookProgress(pages, new Set(["a"]))).toEqual({ read: 1, total: 4, percent: 25 });
    expect(bookProgress(new Set(["a", "b", "c"]), new Set(["a"]))).toMatchObject({ percent: 33 });
    expect(bookProgress(new Set(["a", "b", "c"]), new Set(["a", "b"]))).toMatchObject({ percent: 66 });
  });
  it("shows 100 only when every page is read", () => {
    const all = Array.from({ length: 200 }, (_, i) => `p${i}`);
    expect(bookProgress(new Set(all), new Set(all.slice(1))).percent).toBe(99);
    expect(bookProgress(new Set(all), new Set(all)).percent).toBe(100);
  });
  it("ignores stale paths", () => {
    expect(bookProgress(pages, new Set(["a", "gone"]))).toEqual({ read: 1, total: 4, percent: 25 });
  });
  it("has no percent without real pages", () => {
    expect(bookProgress(new Set(), new Set(["a"]))).toEqual({ read: 0, total: 0, percent: null });
    expect(bookProgress(pages, undefined).percent).toBe(0);
  });
});

describe("data form", () => {
  it("drops malformed values and empty books, and sorts on save", () => {
    const p = progressFromData({ A: ["b", 3, "a"], B: [], C: "x", D: null });
    expect(progressToData(p)).toEqual({ A: ["a", "b"] });
    expect(progressFromData(null).size).toBe(0);
    expect(progressFromData([1]).size).toBe(0);
  });
});

describe("relocate", () => {
  it("moves a renamed file", () => {
    expect(relocatePath("Book/a.md", "Book/a.md", "Book/b.md")).toBe("Book/b.md");
    expect(relocatePath("Book/a.md", "Book/ab.md", "x")).toBeNull();
  });
  it("does not treat a name prefix as a folder", () => {
    expect(relocatePath("Book2/a.md", "Book", "X")).toBeNull();
  });
  it("renaming a page updates its stored path", () => {
    expect(plain(relocateProgress(prog({ Book: ["Book/a.md", "Book/z.md"] }), "Book/a.md", "Book/b.md"))).toEqual({
      Book: ["Book/b.md", "Book/z.md"],
    });
  });
  it("renaming the root folder re-keys the book and moves its pages", () => {
    expect(plain(relocateProgress(prog({ Book: ["Book/a.md"], Other: ["Other/x.md"] }), "Book", "New"))).toEqual({
      New: ["New/a.md"],
      Other: ["Other/x.md"],
    });
  });
  it("moving a page into a subfolder keeps it read", () => {
    expect(plain(relocateProgress(prog({ Book: ["Book/a.md"] }), "Book/a.md", "Book/sub/a.md"))).toEqual({
      Book: ["Book/sub/a.md"],
    });
  });
  it("merges into an existing book on a key collision", () => {
    expect(plain(relocateProgress(prog({ A: ["A/x.md"], B: ["B/y.md"] }), "A", "B"))).toEqual({
      B: ["B/x.md", "B/y.md"].sort(),
    });
  });
  it("returns null when nothing is affected or the path is unchanged", () => {
    expect(relocateProgress(prog({ Book: ["Book/a.md"] }), "Nope", "X")).toBeNull();
    expect(relocateProgress(prog({ Book: ["Book/a.md"] }), "Book", "Book")).toBeNull();
  });
  it("does not change the input", () => {
    const p = prog({ Book: ["Book/a.md"] });
    relocateProgress(p, "Book", "New");
    expect(plain(p)).toEqual({ Book: ["Book/a.md"] });
  });
});

describe("dropPath", () => {
  it("drops a deleted page and a book left with nothing", () => {
    expect(plain(dropPath(prog({ Book: ["Book/a.md", "Book/b.md"] }), "Book/a.md"))).toEqual({ Book: ["Book/b.md"] });
    expect(plain(dropPath(prog({ Book: ["Book/a.md"] }), "Book/a.md"))).toEqual({});
  });
  it("drops a deleted folder's pages and the books rooted in it", () => {
    expect(plain(dropPath(prog({ Book: ["Book/a.md"], "Book/Sub": ["Book/Sub/x.md"], Other: ["Other/y.md"] }), "Book"))).toEqual({
      Other: ["Other/y.md"],
    });
  });
  it("returns null when nothing is affected", () => {
    expect(dropPath(prog({ Book: ["Book/a.md"] }), "Elsewhere")).toBeNull();
  });
});
