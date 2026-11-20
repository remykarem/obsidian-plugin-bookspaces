import { describe, expect, it } from "vitest";
import { calloutTitleOf, deepPlaces, placeAt, plainTitle, type PageStructure } from "../../src/core/tagsDeep";
import { buildTagGroups, rowSubtitle } from "../../src/core/tags";

const h = (heading: string, level: number, offset: number) => ({ heading, level, offset });
const sec = (type: string, start: number, end: number) => ({ type, start, end });
const tag = (t: string, offset: number) => ({ tag: t, offset, line: 0 });
const page = (p: Partial<PageStructure>): PageStructure => ({ headings: [], sections: [], tags: [], allTags: [], ...p });
const none = () => null;
const labels = (s: PageStructure, title: (x: { start: number }) => string | null = none) =>
  deepPlaces(s, title).map((p) => [p.tag, p.label, p.offset]);

describe("calloutTitleOf", () => {
  it("reads the title on the first line, with or without a fold marker", () => {
    expect(calloutTitleOf("> [!note] My title")).toBe("My title");
    expect(calloutTitleOf("> [!tip]- Folded  ")).toBe("Folded");
    expect(calloutTitleOf("> [!tip]+Open")).toBe("Open");
  });
  it("is null for a callout without a title or a line that is no callout", () => {
    expect(calloutTitleOf("> [!note]")).toBeNull();
    expect(calloutTitleOf("> [!note]-   ")).toBeNull();
    expect(calloutTitleOf("> just a quote")).toBeNull();
    expect(calloutTitleOf("text [!note] x")).toBeNull();
  });
  it("shows simple markdown as plain text", () => {
    expect(calloutTitleOf("> [!note] **Bold** and [[Page|alias]] [[Other]] [link](http://x) `code`")).toBe("Bold and alias Other link code");
    expect(plainTitle("==hi== ~~x~~ _y_")).toBe("hi x y");
  });
});

describe("deepPlaces", () => {
  it("labels a tag by the nearest heading above, at any level", () => {
    const s = page({ headings: [h("One", 1, 0), h("Two", 2, 20), h("Three", 3, 40)], tags: [tag("#a", 10), tag("#b", 30), tag("#c", 50)] });
    expect(labels(s)).toEqual([["#a", "One", 10], ["#b", "Two", 30], ["#c", "Three", 50]]);
  });
  it("uses the page (null label) for a tag before the first heading", () => {
    expect(labels(page({ headings: [h("One", 1, 20)], tags: [tag("#a", 5)] }))).toEqual([["#a", null, 5]]);
  });
  it("uses a titled callout's title only, not the heading", () => {
    const s = page({ headings: [h("One", 1, 0)], sections: [sec("heading", 0, 5), sec("callout", 10, 60)], tags: [tag("#a", 30)] });
    expect(labels(s, () => "Callout title")).toEqual([["#a", "Callout title", 30]]);
  });
  it("falls back to the heading, then the page, for an untitled callout", () => {
    const withHeading = page({ headings: [h("One", 1, 0)], sections: [sec("callout", 10, 60)], tags: [tag("#a", 30)] });
    expect(labels(withHeading)).toEqual([["#a", "One", 30]]);
    const bare = page({ sections: [sec("callout", 10, 60)], tags: [tag("#a", 30)] });
    expect(labels(bare)).toEqual([["#a", null, 30]]);
  });
  it("takes the innermost section Obsidian reports, and ignores a non-callout one", () => {
    const s = page({ sections: [sec("callout", 0, 100), sec("callout", 40, 60), sec("list", 70, 90)], tags: [tag("#a", 50), tag("#b", 80)] });
    const title = (x: { start: number }) => (x.start === 40 ? "Inner" : "Outer");
    expect(labels(s, title)).toEqual([["#a", "Inner", 50], ["#b", null, 80]]); // the list is the innermost section: no callout title there
    expect(labels(page({ sections: [sec("list", 0, 100)], headings: [h("H", 1, 0)], tags: [tag("#a", 50)] }))).toEqual([["#a", "H", 50]]);
  });
  it("collapses repeats under one heading or callout, but keeps different places", () => {
    const s = page({ headings: [h("One", 1, 0), h("Two", 1, 100)], tags: [tag("#a", 10), tag("#A", 20), tag("#a", 120), tag("#b", 30)] });
    expect(labels(s)).toEqual([["#a", "One", 10], ["#b", "One", 30], ["#a", "Two", 120]]);
  });
  it("keeps two headings with the same text as two places", () => {
    const s = page({ headings: [h("Same", 2, 0), h("Same", 2, 50)], tags: [tag("#a", 10), tag("#a", 60)] });
    expect(deepPlaces(s, none)).toHaveLength(2);
  });
  it("gives a frontmatter-only tag one page row, first, with no position; an inline tag is not repeated", () => {
    const s = page({ allTags: ["#fm", "#a"], tags: [tag("#a", 10)] });
    expect(labels(s)).toEqual([["#fm", null, null], ["#a", null, 10]]);
  });
  it("lists places in document order whatever the cache order", () => {
    const s = page({ tags: [tag("#b", 30), tag("#a", 10)] });
    expect(labels(s).map((r) => r[2])).toEqual([10, 30]);
  });
});

describe("placeAt", () => {
  it("is the page when nothing encloses the offset", () => {
    expect(placeAt(5, page({}), none)).toEqual({ label: null, key: "p" });
  });
});

describe("buildTagGroups with places", () => {
  const pg = (path: string, title: string, places: ReturnType<typeof deepPlaces>) => ({ path, title, crumbs: ["Part"], tags: [], places });
  it("makes one row per place, in page order then document order, titled by the place", () => {
    const a = pg("a.md", "Alpha", deepPlaces(page({ headings: [h("S1", 1, 0), h("S2", 1, 50)], tags: [tag("#t", 10), tag("#t", 60)] }), none));
    const b = pg("b.md", "Beta", deepPlaces(page({ tags: [tag("#t", 3)] }), none));
    const [g] = buildTagGroups([a, b]);
    expect(g.pages.map((p) => [p.path, p.title, p.at])).toEqual([
      ["a.md", "S1", { offset: 10, line: 0 }], ["a.md", "S2", { offset: 60, line: 0 }], ["b.md", "Beta", { offset: 3, line: 0 }],
    ]);
  });
  it("a frontmatter-only place has at null and the page title", () => {
    const [g] = buildTagGroups([pg("a.md", "Alpha", deepPlaces(page({ allTags: ["#fm"] }), none))]);
    expect(g.pages[0]).toMatchObject({ title: "Alpha", at: null });
  });
});

describe("rowSubtitle", () => {
  const row = (title: string, pageTitle: string | undefined, crumbs: string[]) => ({ path: "x", title, pageTitle, crumbs });
  it("is just the crumbs in page display and when the row title is the page title", () => {
    expect(rowSubtitle(row("P", undefined, ["A", "B"]))).toBe("A › B");
    expect(rowSubtitle(row("P", "P", ["A"]))).toBe("A");
  });
  it("leads with the page title when the row is a heading or callout", () => {
    expect(rowSubtitle(row("Sec", "Page", ["A", "B"]))).toBe("A › B › Page");
    expect(rowSubtitle(row("Sec", "Page", []))).toBe("Page");
  });
});
