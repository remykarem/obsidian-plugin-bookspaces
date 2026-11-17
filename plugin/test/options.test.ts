import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS } from "../src/parser";
import { OPTION_SCHEMA, toOptions } from "../src/options";
import { parseSimpleYaml, readFrontmatter } from "../src/frontmatter";

const run = (raw: Record<string, unknown>) => {
  const w: string[] = [];
  return { o: toOptions(raw, w), w };
};

describe("OPTION_SCHEMA", () => {
  it("has each key and field once", () => {
    expect(new Set(OPTION_SCHEMA.map((s) => s.key)).size).toBe(9);
    expect(new Set(OPTION_SCHEMA.map((s) => s.field)).size).toBe(9);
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
      syllabusVersion: 3, syllabusTitle: 5, syllabusNumbered: true, syllabusCollapsible: true,
      syllabusStubs: ["empty"], syllabusUnsorted: "hide", syllabusGlossary: false,
      syllabusExclude: ["a"], syllabusNewPages: "ask",
    });
    expect(w).toEqual([]);
    expect(o).toEqual({ version: 3, title: "5", numbered: true, collapsible: true,
      stubs: ["empty"], unsorted: "hide", glossary: false, exclude: ["a"], newPages: "ask" });
  });
  it("rejects bad values with the exact warning", () => {
    const bad = { syllabusVersion: 0, syllabusTitle: "", syllabusNumbered: "x", syllabusCollapsible: 1,
      syllabusStubs: ["x"], syllabusUnsorted: "no", syllabusGlossary: "yes", syllabusExclude: [1],
      syllabusNewPages: "nope" };
    const { o, w } = run(bad);
    expect(o).toEqual(DEFAULT_OPTIONS);
    expect(w).toHaveLength(9);
    expect(w).toContain("syllabusGlossary: expected true or false; using the default");
    expect(w[0]).toBe("syllabusVersion: expected a positive integer; using the default");
  });
  it("syllabusGlossary defaults to true and parses booleans", () => {
    expect(run({}).o.glossary).toBe(true);
    expect(run({ syllabusGlossary: false }).o.glossary).toBe(false);
    expect(run({ syllabusGlossary: "false" }).w).toHaveLength(1);
  });
  it("ignores a retired syllabusExpand key without a warning", () => {
    for (const v of ["all", 2, 0, "junk"]) {
      const { o, w } = run({ syllabusExpand: v });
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
