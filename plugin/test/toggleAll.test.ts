import { describe, expect, it } from "vitest";
import { buildRows, type Resolver, type Row } from "../src/model";
import { parseSyllabus } from "../src/parser";
import { toggledFor } from "../src/toggleAll";
import { expandCollapseEntries } from "../src/optionsMenu";
import { DEFAULT_OPTIONS } from "../src/options";

const resolver: Resolver = { resolve: () => null };
const SRC = (expand: string, collapsible = true) => `---
syllabusCollapsible: ${collapsible}
syllabusExpand: ${expand}
---
- Top
  - Mid
    - Deep
      - Deeper
  - Leaf
---
# Part A
- A1
  - A1a
    - A1aa
- Leaf2
# Part B
- B1
# Part A
- A1
  - dup
`;
const rowsOf = (book: ReturnType<typeof parseSyllabus>, toggled: Set<string>): Row[] =>
  buildRows(book, resolver, { toggled, filter: "", activePath: null });
const collapsibleRows = (rows: Row[]) =>
  rows.filter((r) => r.kind === "part" || (r.kind === "entry" && r.hasChildren));
const state = (r: Row) => (r.kind === "separator" ? null : r.collapsed);

describe("toggledFor", () => {
  for (const expand of ["all", "1", "2", "3"]) {
    for (const target of ["expanded", "collapsed"] as const) {
      it(`expand=${expand}: every collapsible row ends up ${target}`, () => {
        const book = parseSyllabus(SRC(expand));
        const rows = collapsibleRows(rowsOf(book, toggledFor(book, book.options, target)));
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) expect(state(r)).toBe(target === "collapsed");
      });
    }
  }

  it("collapsed hides everything below the top level; expanded shows all entries", () => {
    const book = parseSyllabus(SRC("2"));
    const n = (t: "expanded" | "collapsed") => rowsOf(book, toggledFor(book, book.options, t));
    expect(n("expanded").filter((r) => r.kind === "entry").length).toBe(12);
    expect(n("collapsed").map((r) => (r.kind === "entry" || r.kind === "part" ? r.title : "---"))).toEqual([
      "Top", "---", "Part A", "Part B", "Part A",
    ]);
  });

  it("is idempotent and independent of prior toggles", () => {
    for (const expand of ["all", "2"]) {
      const book = parseSyllabus(SRC(expand));
      for (const t of ["expanded", "collapsed"] as const) {
        const once = toggledFor(book, book.options, t);
        expect([...toggledFor(book, book.options, t)].sort()).toEqual([...once].sort());
        expect(rowsOf(book, once)).toEqual(rowsOf(book, new Set(once)));
      }
    }
  });

  it("expanded under expand=all is empty; no collapsible nodes gives empty sets", () => {
    const book = parseSyllabus(SRC("all"));
    expect(toggledFor(book, book.options, "expanded").size).toBe(0);
    const flat = parseSyllabus("---\nsyllabusCollapsible: true\n---\n- One\n- Two\n---\n- Three\n");
    expect(toggledFor(flat, flat.options, "collapsed").size).toBe(0);
    expect(toggledFor(flat, flat.options, "expanded").size).toBe(0);
  });

  it("only flips what is needed (parts need a key only to collapse)", () => {
    const book = parseSyllabus(SRC("all"));
    const keys = [...toggledFor(book, book.options, "collapsed")];
    expect(keys).toContain("part:Part A");
    expect(keys).toContain("part:Part A~2");
    expect(keys).toContain("/Top/Mid");
    expect(keys.some((k) => k.includes("Leaf"))).toBe(false);
  });
});

describe("expandCollapseEntries", () => {
  const titles = (collapsible: boolean) =>
    expandCollapseEntries({ ...DEFAULT_OPTIONS, collapsible }, () => {}).map((e) => (e === "separator" ? "---" : e.title));
  it("appears only when the book is collapsible", () => {
    expect(titles(true)).toEqual(["Expand all", "Collapse all"]);
    expect(titles(false)).toEqual([]);
  });
  it("calls back with the target", () => {
    const got: string[] = [];
    for (const e of expandCollapseEntries({ ...DEFAULT_OPTIONS, collapsible: true }, (t) => got.push(t))) {
      if (e !== "separator") e.onClick();
    }
    expect(got).toEqual(["expanded", "collapsed"]);
  });
});
