import { describe, expect, it } from "vitest";
import { byLastEdited, lastEditedByRoot } from "../../src/core/bookRoots";

const f = (path: string, mtime: number) => ({ path, mtime });

describe("lastEditedByRoot", () => {
  it("takes the newest file a book owns, its BOOKSPACE.md included", () => {
    const m = lastEditedByRoot(["A", "B"], [f("A/BOOKSPACE.md", 5), f("A/x.md", 9), f("A/sub/y.md", 7), f("B/BOOKSPACE.md", 3)]);
    expect(m.get("A")).toBe(9);
    expect(m.get("B")).toBe(3);
  });
  it("gives a file in a nested book to that book only", () => {
    const m = lastEditedByRoot(["A", "A/N"], [f("A/x.md", 4), f("A/N/y.md", 99)]);
    expect(m.get("A")).toBe(4);
    expect(m.get("A/N")).toBe(99);
  });
  it("ignores files outside every book and gives an empty book 0", () => {
    const m = lastEditedByRoot(["A", "B"], [f("Z/x.md", 50), f("A/x.md", 2)]);
    expect(m.get("B")).toBe(0);
    expect(m.get("A")).toBe(2);
  });
  it("a book at the vault root owns every file that no deeper book owns", () => {
    const m = lastEditedByRoot(["", "A"], [f("n.md", 8), f("A/x.md", 3)]);
    expect(m.get("")).toBe(8);
    expect(m.get("A")).toBe(3);
  });
});

describe("byLastEdited", () => {
  const books = [{ root: "a", t: "Alpha" }, { root: "b", t: "Beta" }, { root: "c", t: "Gamma" }, { root: "d", t: "Delta" }];
  const title = (b: { t: string }) => b.t;
  it("lists the newest first and breaks ties by title then folder", () => {
    const edited = new Map([["a", 1], ["b", 9], ["c", 9], ["d", 5]]);
    expect(byLastEdited(books, edited, title).map((b) => b.root)).toEqual(["b", "c", "d", "a"]);
  });
  it("puts books with no time last, in title order, and does not change its input", () => {
    const before = books.map((b) => b.root);
    expect(byLastEdited(books, new Map(), title).map((b) => b.root)).toEqual(["a", "b", "d", "c"]);
    expect(books.map((b) => b.root)).toEqual(before);
  });
});
