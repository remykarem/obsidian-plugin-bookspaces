import { describe, expect, it } from "vitest";
import { parseBookspace } from "../../src/core/parser";
import type { Resolver } from "../../src/core/model";
import { bookPageCrumbs, buildTagGroups, crumbText, normalizeTag, uniqueTags, type PageTags } from "../../src/core/tags";

const BOOK = `
- [[Intro]]
- Draft idea
- [Ghost](./ghost.md)
- [Site](https://example.com)

# Part One

- [[Basics]]
  - [[Advanced]]
    - [[Deep]]
- [[Intro|Again]]

---

- [[After]]

# Part Two

- [[Other]]
`;

/** Resolves every wikilink except Ghost-like missing ones. */
const resolver: Resolver = {
  resolve: (t) => (t.kind === "wikilink" ? { path: `${t.link}.md`, empty: false } : null),
};

describe("normalizeTag / uniqueTags", () => {
  it("makes sure a tag has exactly one leading #", () => {
    expect(normalizeTag("interview")).toBe("#interview");
    expect(normalizeTag("#interview")).toBe("#interview");
    expect(normalizeTag("  ##a/b ")).toBe("#a/b");
  });
  it("rejects empty and spaced tags", () => {
    expect(normalizeTag("")).toBeNull();
    expect(normalizeTag("#")).toBeNull();
    expect(normalizeTag("a b")).toBeNull();
  });
  it("dedupes case-insensitively, keeping the first casing", () => {
    expect(uniqueTags(["Todo", "#todo", "#TODO", "#Idea"])).toEqual(["#Todo", "#Idea"]);
  });
});

describe("bookPageCrumbs", () => {
  const crumbs = bookPageCrumbs(parseBookspace(BOOK), resolver, (e) => (e.title === "Basics" ? "Basics Live" : null));
  const of = (path: string) => crumbs.find((c) => c.path === path)?.crumbs;

  it("lists linked pages in book order, once each; stubs, missing links and external links are left out", () => {
    expect(crumbs.map((c) => c.path)).toEqual(["Intro.md", "Basics.md", "Advanced.md", "Deep.md", "After.md", "Other.md"]);
  });
  it("a top-level entry outside any part has an empty breadcrumb", () => {
    expect(of("Intro.md")).toEqual([]);
  });
  it("a top-level entry in a part has just the part", () => {
    expect(of("Basics.md")).toEqual(["Part One"]);
  });
  it("nested entries add their ancestors, by live title, not their own", () => {
    expect(of("Advanced.md")).toEqual(["Part One", "Basics Live"]);
    expect(of("Deep.md")).toEqual(["Part One", "Basics Live", "Advanced"]);
  });
  it("a --- ends the part's scope", () => {
    expect(of("After.md")).toEqual([]);
    expect(of("Other.md")).toEqual(["Part Two"]);
  });
  it("joins with a chevron", () => {
    expect(crumbText(["A", "B", "C"])).toBe("A › B › C");
  });
});

const page = (path: string, tags: string[], crumbs: string[] = []): PageTags => ({ path, title: path, crumbs, tags });

describe("buildTagGroups", () => {
  it("groups pages per tag in the order given, one entry per page per tag", () => {
    const g = buildTagGroups([page("a", ["#x", "#x", "#y"]), page("b", ["#x"])]);
    expect(g.map((t) => [t.tag, t.pages.map((p) => p.path)])).toEqual([["#x", ["a", "b"]], ["#y", ["a"]]]);
  });
  it("keeps nested tags flat: #a/b is its own group, not under #a", () => {
    const g = buildTagGroups([page("p", ["#interview/google"]), page("q", ["#interview"])]);
    expect(g.map((t) => [t.tag, t.pages.map((x) => x.path)])).toEqual([["#interview", ["q"]], ["#interview/google", ["p"]]]);
  });
  it("merges case-insensitively under the first-seen casing", () => {
    const g = buildTagGroups([page("a", ["#Todo"]), page("b", ["#todo"]), page("c", ["TODO"])]);
    expect(g).toHaveLength(1);
    expect(g[0].tag).toBe("#Todo");
    expect(g[0].pages.map((p) => p.path)).toEqual(["a", "b", "c"]);
  });
  it("normalises tags without a # (frontmatter forms)", () => {
    expect(buildTagGroups([page("a", ["plain"])])[0].tag).toBe("#plain");
  });
  it("sorts groups alphabetically, case-insensitively", () => {
    const g = buildTagGroups([page("a", ["#banana", "#Apple", "#cherry"])]);
    expect(g.map((t) => t.tag)).toEqual(["#Apple", "#banana", "#cherry"]);
  });
  it("carries the title and breadcrumb of each page", () => {
    const g = buildTagGroups([{ path: "p", title: "T", crumbs: ["Part", "Parent"], tags: ["#x"] }]);
    expect(g[0].pages[0]).toEqual({ path: "p", title: "T", crumbs: ["Part", "Parent"] });
  });
  it("is empty without tags", () => {
    expect(buildTagGroups([page("a", [])])).toEqual([]);
  });
});
