import { describe, expect, it } from "vitest";
import { parseConcepts } from "../../src/core/concepts";
import { entryText, filterGlossary, groupByLetter, isAlias } from "../../src/glossary/glossary";
import { mergeEntries, tagImported, withMentions } from "../../src/glossary/importedTerms";
import { buildMatcher } from "../../src/core/termMatcher";
import { mentionedKeys } from "../../src/core/pageMentions";
import { bookEntries } from "../helpers/aliasBook";

const rows = (es: { term: string }[]) => es.map((e) => e.term);

describe("Glossary rows (AC1)", () => {
  const es = bookEntries({
    "a.md": '**Zebra** / **Equid** (aka "**Stripey**") — A striped animal.\n\n**Apple** — A fruit.',
  });
  it("a term with k aliases lists k+1 rows, sorted with everything else", () => {
    expect(rows(es)).toEqual(["Apple", "Equid", "Stripey", "Zebra"]);
    expect(es.filter(isAlias).map((e) => e.aliasOf)).toEqual(["Zebra", "Zebra"]);
  });
  it("the main row has the definition, an alias row says `see <main>`", () => {
    const z = es.find((e) => e.term === "Zebra")!;
    const q = es.find((e) => e.term === "Equid")!;
    expect(entryText(z)).toBe("A striped animal.");
    expect(entryText(q)).toBe("see Zebra");
    expect(z.aliases).toEqual(["Equid", "Stripey"]);
  });
  it("rows group under their own letter", () => {
    expect(groupByLetter(es).map((g) => [g.letter, rows(g.entries)])).toEqual([
      ["A", ["Apple"]],
      ["E", ["Equid"]],
      ["S", ["Stripey"]],
      ["Z", ["Zebra"]],
    ]);
  });
  it("typing an alias shows the alias row and its main row", () => {
    expect(rows(filterGlossary(es, "stripey"))).toEqual(["Equid", "Stripey", "Zebra"]);
  });
  it("typing the main term shows the main row and its alias rows", () => {
    expect(rows(filterGlossary(es, "zebra"))).toEqual(["Equid", "Stripey", "Zebra"]);
  });
  it("typing a word of the definition shows the family too; other terms stay out", () => {
    expect(rows(filterGlossary(es, "striped"))).toEqual(["Equid", "Stripey", "Zebra"]);
    expect(rows(filterGlossary(es, "fruit"))).toEqual(["Apple"]);
    expect(filterGlossary(es, "")).toBe(es);
    expect(filterGlossary(es, "nothing")).toEqual([]);
  });
  it("an alias row knows where its main term is", () => {
    const z = es.find((e) => e.term === "Zebra")!;
    expect(es.filter(isAlias).every((e) => e.mainStart === z.start && e.path === z.path)).toBe(true);
  });
});

describe("a main term defined on several pages", () => {
  const es = bookEntries({
    "a.md": "**Cache** / **Store** — First.",
    "b.md": '**Cache** (aka "**Buffer**") — Second.',
  });
  it("each definition keeps its own alias rows", () => {
    expect(es.map((e) => [e.term, e.path, e.aliasOf ?? ""])).toEqual([
      ["Buffer", "b.md", "Cache"],
      ["Cache", "a.md", ""],
      ["Cache", "b.md", ""],
      ["Store", "a.md", "Cache"],
    ]);
  });
  it("filtering by one page's alias brings only that page's main row", () => {
    expect(es.filter((e) => filterGlossary(es, "buffer").includes(e)).map((e) => [e.term, e.path])).toEqual([["Buffer", "b.md"], ["Cache", "b.md"]]);
  });
  it("an alias's `see` points to its own main row (same page, same offset)", () => {
    const buffer = es.find((e) => e.term === "Buffer")!;
    const main = es.find((e) => e.term === "Cache" && e.path === "b.md")!;
    expect([buffer.path, buffer.mainStart]).toEqual([main.path, main.start]);
  });
});

describe("the same alias claimed by two main terms", () => {
  const es = bookEntries({
    "a.md": "**Alpha** / **Shared** — A.",
    "b.md": "**Beta** / **Shared** — B.",
  });
  it("is shown under both", () => {
    expect(es.filter((e) => e.term === "Shared").map((e) => e.aliasOf)).toEqual(["Alpha", "Beta"]);
  });
  it("the underline resolves to the first in book order", () => {
    const merged = mergeEntries(es, []);
    expect(merged.filter((e) => e.term === "Shared")[0].aliasOf).toBe("Alpha");
  });
  it("a book's own definition of the spelling beats an alias of it", () => {
    const own = bookEntries({ "a.md": "**Alpha** / **Beta** — A.", "b.md": "**Beta** — Real." });
    const first = mergeEntries(own, []).find((e) => e.term === "Beta")!;
    expect(isAlias(first)).toBe(false);
  });
  it("the book read wins over an imported book, mains before aliases within each", () => {
    const theirs = tagImported(bookEntries({ "t.md": "**Beta** — Theirs. **Zed** / **Shared** — Z." }), { root: "B", title: "B", glossary: true });
    const merged = mergeEntries(es, [theirs]);
    expect(merged.filter((e) => e.term === "Shared").map((e) => [e.aliasOf, e.fromBook?.root ?? ""])).toEqual([["Alpha", ""], ["Beta", ""], ["Zed", "B"]]);
  });
});

describe("the From <book> tab (AC1, AC6)", () => {
  const theirs = tagImported(bookEntries({ "t.md": "**Router** / **Gateway** / **Hub** — Forwards packets." }), { root: "B", title: "B", glossary: true });
  const pages = [{ path: "p.md", title: "P" }, { path: "q.md", title: "Q" }];
  const found = (texts: Record<string, string>) => {
    const matcher = buildMatcher(theirs.map((e) => e.term))!;
    return new Map(Object.entries(texts).map(([p, t]) => [p, mentionedKeys(t, matcher)]));
  };
  it("an imported alias row appears when that alias is mentioned, the main row when the main is", () => {
    const only = withMentions(theirs, found({ "p.md": "We use a gateway here." }), pages);
    expect(rows(only)).toEqual(["Gateway"]);
    expect(entryText(only[0])).toBe("see Router");
    const both = withMentions(theirs, found({ "p.md": "A router.", "q.md": "A Hub." }), pages);
    expect(both.map((e) => [e.term, e.pages.map((p) => p.title)])).toEqual([["Hub", ["Q"]], ["Router", ["P"]]]);
  });
  it("the filter then applies with the family rule", () => {
    const list = withMentions(theirs, found({ "p.md": "router and gateway" }), pages);
    expect(rows(filterGlossary(list, "gateway"))).toEqual(["Gateway", "Router"]);
  });
  it("imported alias entries carry the imported book", () => {
    expect(theirs.filter(isAlias).every((e) => e.fromBook?.root === "B")).toBe(true);
  });
});

describe("Concepts as glossary rows (AC5)", () => {
  const concepts = parseConcepts('- **a** / **b** — A thing.\n- **c** (aka "**d**")\n- **e** — E.');
  it("a concept's aliases are alias rows beside the concept", () => {
    const es = bookEntries({ "p.md": "**e** — Defined on a page." }, concepts);
    expect(es.map((e) => [e.term, e.aliasOf ?? "", !!e.concept])).toEqual([
      ["a", "", true],
      ["b", "a", true],
      ["c", "", true],
      ["d", "c", true],
      ["e", "", false],
    ]);
    expect(es.find((e) => e.term === "a")!.aliases).toEqual(["b"]);
    expect(entryText(es.find((e) => e.term === "d")!)).toBe("see c");
    expect(entryText(es.find((e) => e.term === "c")!)).toBe("No definition yet");
  });
  it("a concept whose term a page defines is dropped with its aliases", () => {
    const es = bookEntries({ "p.md": "**a** — On a page." }, concepts);
    expect(es.filter((e) => e.term === "b")).toEqual([]);
  });
  it("alias rows have the position of their own bold span in the concepts file", () => {
    const file = '- **a** / **b** — A thing.\n';
    const es = bookEntries({}, parseConcepts(file));
    const b = es.find((e) => e.term === "b")!;
    expect(file.slice(b.start, b.end)).toBe("**b**");
    expect(b.line).toBe(0);
  });
});
