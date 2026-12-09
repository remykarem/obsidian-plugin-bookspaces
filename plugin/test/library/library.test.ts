import { describe, expect, it } from "vitest";
import { groupHeader, libraryGroups, summarizeBook, summaryHint } from "../../src/library/library";
import { parseBookspace } from "../../src/core/parser";

const body = `# Part
- [One](./one.md)
  - Stub child
- Stub top
- [[Wiki]]
- [Ext](https://x.org)
`;

describe("summarizeBook", () => {
  it("counts entries at any depth", () => {
    expect(summarizeBook(parseBookspace(body))).toBe(5);
  });
  it("is zero for an empty book", () => {
    expect(summarizeBook(parseBookspace(""))).toBe(0);
  });
});

describe("summaryHint", () => {
  it("pluralises", () => {
    expect(summaryHint(34)).toBe("34 pages");
    expect(summaryHint(1)).toBe("1 page");
    expect(summaryHint(0)).toBe("0 pages");
  });
});

describe("groupHeader", () => {
  it("is null without a parent folder, else the parent path joined with ' / '", () => {
    expect(groupHeader("")).toBeNull();
    expect(groupHeader("book")).toBeNull();
    expect(groupHeader("Cat/book")).toBe("Cat");
    expect(groupHeader("A/B/book")).toBe("A / B");
  });
});

describe("libraryGroups", () => {
  const mk = (root: string, title: string) => ({ root, title, book: parseBookspace(body) });
  const books = [
    mk("b/zeta", "Zeta"),
    mk("a/alpha", "alpha"),
    mk("b/Mid", "Middle"),
    mk("top-book", "Top"),
    mk("", "Vault"),
    mk("A/B/deep", "Deep"),
    mk("a10/x", "X"),
    mk("a2/y", "Y"),
  ];

  it("lists books without a parent folder first, with no header", () => {
    const g = libraryGroups(books, "", null);
    expect(g[0].header).toBeNull();
    expect(g[0].items.map((i) => i.title)).toEqual(["Top", "Vault"]);
    expect(g.slice(1).every((x) => x.header !== null)).toBe(true);
  });
  it("groups by parent folder, alphabetical (numeric, case-insensitive), books alphabetical", () => {
    const g = libraryGroups(books, "", null);
    expect(g.map((x) => x.header)).toEqual([null, "a", "A / B", "a2", "a10", "b"]);
    expect(g[5].items.map((i) => i.title)).toEqual(["Middle", "Zeta"]);
  });
  it("uses the full parent path for deep nesting", () => {
    const g = libraryGroups(books, "deep", null);
    expect(g).toEqual([{ header: "A / B", items: [expect.objectContaining({ root: "A/B/deep" })] }]);
  });
  it("does not move the last-opened book, only marks it", () => {
    const g = libraryGroups(books, "", "b/zeta");
    expect(g[5].items.map((i) => [i.title, i.pinned])).toEqual([["Middle", false], ["Zeta", true]]);
  });
  it("filters by title, folder or header and hides empty headers", () => {
    expect(libraryGroups(books, "  MID ", null).map((x) => x.header)).toEqual(["b"]);
    const byHeader = libraryGroups(books, "a2", null);
    expect(byHeader.map((x) => x.header)).toEqual(["a2"]);
    expect(libraryGroups(books, "a2 y", null)).toHaveLength(1);
    expect(libraryGroups(books, "nope", null)).toEqual([]);
  });
  it("gives no hint by default, and the page count when asked", () => {
    expect(libraryGroups(books, "zeta", null)[0].items[0].hint).toBe("");
    expect(libraryGroups(books, "zeta", null, true)[0].items[0].hint).toBe("5 pages");
  });
});
