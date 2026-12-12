import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS } from "../../src/core/parser";
import { OPTION_SCHEMA, toOptions } from "../../src/core/options";
import { parseSimpleYaml, readFrontmatter } from "../../src/core/frontmatter";

const run = (raw: Record<string, unknown>) => {
  const w: string[] = [];
  return { o: toOptions(raw, w), w };
};

describe("OPTION_SCHEMA", () => {
  it("has each key and field once", () => {
    expect(new Set(OPTION_SCHEMA.map((s) => s.key)).size).toBe(17);
    expect(new Set(OPTION_SCHEMA.map((s) => s.field)).size).toBe(17);
  });
  it("defaults equal DEFAULT_OPTIONS", () => {
    const d: Record<string, unknown> = {};
    for (const s of OPTION_SCHEMA) if (s.default !== undefined) d[s.field] = s.default;
    expect(d).toEqual(DEFAULT_OPTIONS);
    expect(run({}).o).toEqual(DEFAULT_OPTIONS);
    expect(run({}).o.exclude).not.toBe(DEFAULT_OPTIONS.exclude);
  });
  it("accepts valid values of every kind", () => {
    const { o, w } = run({
      bookspaceVersion: 3, bookspaceTitle: 5, bookspaceNumbered: true, bookspaceCollapsible: true,
      bookspaceStubs: ["empty"], bookspaceUnsorted: "hide", bookspaceGlossary: false, bookspaceTags: false, bookspaceTagsDisplay: "deep", bookspaceQuotes: false, bookspaceConcepts: false, bookspaceRelated: false, bookspaceRelations: false, bookspaceProgress: false,
      bookspaceExclude: ["a"], bookspaceImports: ["Notes"], bookspaceNewPages: "ask",
    });
    expect(w).toEqual([]);
    expect(o).toEqual({ version: 3, title: "5", numbered: true, collapsible: true,
      stubs: ["empty"], unsorted: "hide", glossary: false, tags: false, tagsDisplay: "deep", quotes: false, concepts: false, related: false, relations: false, progress: false, exclude: ["a"], imports: ["Notes"], newPages: "ask" });
  });
  it("rejects bad values with the exact warning", () => {
    const bad = { bookspaceVersion: 0, bookspaceTitle: "", bookspaceNumbered: "x", bookspaceCollapsible: 1,
      bookspaceStubs: ["x"], bookspaceUnsorted: "no", bookspaceGlossary: "yes", bookspaceTags: "no", bookspaceTagsDisplay: "both", bookspaceQuotes: "no", bookspaceConcepts: "no", bookspaceRelated: "no", bookspaceProgress: "no", bookspaceExclude: [1], bookspaceImports: "Notes",
      bookspaceNewPages: "nope" };
    const { o, w } = run(bad);
    expect(o).toEqual(DEFAULT_OPTIONS);
    expect(w).toHaveLength(16);
    expect(w).toContain("bookspaceImports: expected a list of book folder paths; using the default");
    expect(w).toContain("bookspaceGlossary: expected true or false; using the default");
    expect(w[0]).toBe("bookspaceVersion: expected a positive integer; using the default");
  });
  describe("bookspaceImports and its retired name bookspaceImportGlossary", () => {
    const RENAMED = "bookspaceImportGlossary was renamed bookspaceImports; it still works, rename it";
    it("new key alone: used, no warning", () => {
      const { o, w } = run({ bookspaceImports: ["B", "C"] });
      expect(o.imports).toEqual(["B", "C"]);
      expect(w).toEqual([]);
    });
    it("legacy key alone: still read, with the rename warning", () => {
      const { o, w } = run({ bookspaceImportGlossary: ["B"] });
      expect(o.imports).toEqual(["B"]);
      expect(w).toEqual([RENAMED]);
    });
    it("both: merged, new key first, no duplicates (stray slashes ignored)", () => {
      const { o, w } = run({ bookspaceImportGlossary: ["B", "D", "C/"], bookspaceImports: ["C", "B"] });
      expect(o.imports).toEqual(["C", "B", "D"]);
      expect(w).toEqual([RENAMED]);
    });
    it("a bad legacy value warns and adds nothing", () => {
      const { o, w } = run({ bookspaceImportGlossary: "B", bookspaceImports: ["C"] });
      expect(o.imports).toEqual(["C"]);
      expect(w).toEqual([RENAMED, "bookspaceImportGlossary: expected a list of book folder paths; using the default"]);
    });
  });
  it("bookspaceGlossary defaults to true and parses booleans", () => {
    expect(run({}).o.glossary).toBe(true);
    expect(run({ bookspaceGlossary: false }).o.glossary).toBe(false);
    expect(run({ bookspaceGlossary: "false" }).w).toHaveLength(1);
  });
  it("bookspaceTags defaults to true and parses booleans", () => {
    expect(run({}).o.tags).toBe(true);
    expect(run({ bookspaceTags: false }).o.tags).toBe(false);
    expect(run({ bookspaceTags: "false" }).w).toEqual(["bookspaceTags: expected true or false; using the default"]);
  });
  it("bookspaceQuotes defaults to true and parses booleans", () => {
    expect(run({}).o.quotes).toBe(true);
    expect(run({ bookspaceQuotes: false }).o.quotes).toBe(false);
    expect(run({ bookspaceQuotes: "false" }).w).toEqual(["bookspaceQuotes: expected true or false; using the default"]);
  });
  it("bookspaceConcepts defaults to true and parses booleans", () => {
    expect(run({}).o.concepts).toBe(true);
    expect(run({ bookspaceConcepts: false }).o.concepts).toBe(false);
    expect(run({ bookspaceConcepts: "false" }).w).toEqual(["bookspaceConcepts: expected true or false; using the default"]);
  });
  it("bookspaceProgress defaults to false and parses booleans", () => {
    expect(run({}).o.progress).toBe(false);
    expect(run({ bookspaceProgress: true }).o.progress).toBe(true);
    expect(run({ bookspaceProgress: false }).o.progress).toBe(false);
    expect(run({ bookspaceProgress: "false" }).w).toEqual(["bookspaceProgress: expected true or false; using the default"]);
  });
  it("ignores a retired bookspaceExpand key without a warning", () => {
    for (const v of ["all", 2, 0, "junk"]) {
      const { o, w } = run({ bookspaceExpand: v });
      expect(w).toEqual([]);
      expect(o).toEqual(DEFAULT_OPTIONS);
      expect("expand" in o).toBe(false);
    }
  });
});

describe("frontmatter", () => {
  it("only at file start, BOM tolerated", () => {
    expect(readFrontmatter("\uFEFF---\na: 1\n---\nx").fm).toEqual({ raw: { a: 1 }, start: 3 });
    expect(readFrontmatter("\n---\na: 1\n---\n").fm.start).toBe(0);
    expect(readFrontmatter("---\na: 1\n").fm.start).toBe(0);
  });
  it("reads lists and quotes", () => {
    expect(parseSimpleYaml(["k: [a, 'b''c']", "l:", "  - x", "t: \"q\\\"\""])).toEqual({
      k: ["a", "b'c"], l: ["x"], t: 'q"',
    });
  });
});

describe("bookspaceRelated", () => {
  it("defaults to true, parses booleans, warns on anything else, has a gear toggle", () => {
    expect(run({}).o.related).toBe(true);
    expect(run({ bookspaceRelated: false }).o.related).toBe(false);
    expect(run({ bookspaceRelated: "off" }).w).toEqual(["bookspaceRelated: expected true or false; using the default"]);
    expect(OPTION_SCHEMA.find((s) => s.key === "bookspaceRelated")!.menu).toEqual({ type: "toggle", title: "Show related pages" });
  });
});

describe("bookspaceRelations", () => {
  it("defaults to true, parses booleans, warns on anything else, has a gear toggle", () => {
    expect(run({}).o.relations).toBe(true);
    expect(run({ bookspaceRelations: false }).o.relations).toBe(false);
    expect(run({ bookspaceRelations: "off" }).w).toEqual(["bookspaceRelations: expected true or false; using the default"]);
    expect(OPTION_SCHEMA.find((s) => s.key === "bookspaceRelations")!.menu).toEqual({ type: "toggle", title: "Show relations" });
  });
});
