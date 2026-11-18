import { describe, expect, it } from "vitest";
import { ownerOf, revealTarget } from "../../src/library/reveal";

describe("ownerOf", () => {
  it("picks the deepest root (a book inside a book)", () => {
    const roots = ["Books/A", "Books/A/Inner"];
    expect(ownerOf(roots, "Books/A/Inner/x.md")).toBe("Books/A/Inner");
    expect(ownerOf(roots, "Books/A/x.md")).toBe("Books/A");
  });
  it("respects the path boundary", () => {
    expect(ownerOf(["Books/A"], "Books/AB/x.md")).toBeNull();
    expect(ownerOf(["Books/AB"], "Books/A/x.md")).toBeNull();
  });
  it("a vault-root book owns everything, but loses to a deeper one", () => {
    expect(ownerOf([""], "any/x.md")).toBe("");
    expect(ownerOf(["", "B"], "B/x.md")).toBe("B");
    expect(ownerOf(["", "B"], "C/x.md")).toBe("");
  });
  it("returns null outside any book", () => {
    expect(ownerOf(["A"], "x.md")).toBeNull();
    expect(ownerOf([], "x.md")).toBeNull();
  });
});

describe("revealTarget", () => {
  it("a book-root folder reveals the book", () => {
    expect(revealTarget(["Books/A"], "Books/A", true)).toEqual({ kind: "book", root: "Books/A" });
    expect(revealTarget([""], "", true)).toEqual({ kind: "book", root: "" });
  });
  it("a non-root folder is not offered, even inside a book or on a name boundary", () => {
    expect(revealTarget(["Books/A"], "Books/A/sub", true)).toBeNull();
    expect(revealTarget(["Books/A"], "Books/AB", true)).toBeNull();
    expect(revealTarget(["Books/A"], "Books", true)).toBeNull();
  });
  it("a nested book root folder reveals the nested book", () => {
    expect(revealTarget(["A", "A/B"], "A/B", true)).toEqual({ kind: "book", root: "A/B" });
  });
  it("a file reveals its page in the owning (deepest) book", () => {
    expect(revealTarget(["A", "A/B"], "A/B/p.md", false)).toEqual({ kind: "page", root: "A/B", path: "A/B/p.md" });
    expect(revealTarget(["A"], "A/p.md", false)).toEqual({ kind: "page", root: "A", path: "A/p.md" });
  });
  it("files outside any book, or across a name boundary, are not offered", () => {
    expect(revealTarget(["A"], "x.md", false)).toBeNull();
    expect(revealTarget(["Books/A"], "Books/AB/p.md", false)).toBeNull();
  });
  it("vault-root book claims all files", () => {
    expect(revealTarget([""], "x/y.md", false)).toEqual({ kind: "page", root: "", path: "x/y.md" });
  });
});
