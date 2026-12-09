import { describe, expect, it } from "vitest";
import { convertSummary } from "../../src/bookCreation/convertSummary";
import { parseBookspace } from "../../src/core/parser";
import { DEFAULT_PART_MARK, load, partMark } from "../../src/edits/editOps/doc";
import { insertPart, insertPartBelow, renamePart } from "../../src/edits/edits";

const shape = (t: string) => JSON.stringify(parseBookspace(t).nodes);
const partTitles = (t: string) => parseBookspace(t).nodes.flatMap((n) => (n.type === "part" ? [n.title] : []));

describe("parser reads H1 and H2 Parts", () => {
  it("gives the same nodes for `# A` and `## A`", () => {
    const h1 = "- x\n\n# A\n\n- a\n";
    const h2 = "- x\n\n## A\n\n- a\n";
    expect(partTitles(h1)).toEqual(["A"]);
    expect(partTitles(h2)).toEqual(["A"]);
    expect(shape(h2)).toBe(shape(h1));
  });
  it("does not read `### A` as a Part", () => {
    expect(partTitles("### A\n\n- a\n")).toEqual([]);
  });
  it("reads a book mixing both levels", () => {
    expect(partTitles("# A\n\n- a\n\n## B\n\n- b\n\n# C\n")).toEqual(["A", "B", "C"]);
  });
});

describe("partMark", () => {
  const mark = (t: string) => partMark(load(t));
  it("takes the mark of the first Part, defaulting to ##", () => {
    expect(mark("- a\n\n# A\n\n## B\n")).toBe("#");
    expect(mark("- a\n\n## A\n\n# B\n")).toBe("##");
    expect(mark("- a\n")).toBe(DEFAULT_PART_MARK);
    expect(DEFAULT_PART_MARK).toBe("##");
  });
  it("ignores frontmatter", () => {
    expect(mark("---\n# fm\n---\n\n## A\n")).toBe("##");
  });
  it("ignores deeper headings", () => {
    expect(mark("### x\n\n## A\n")).toBe("##");
  });
  it("ignores a heading in a fence or an HTML comment", () => {
    expect(mark("```\n# fenced\n```\n\n## A\n")).toBe("##");
    expect(mark("<!--\n# c\n-->\n\n## A\n")).toBe("##");
  });
});

describe("insertPart writes the book's own level", () => {
  it("# into an H1 book", () => {
    expect(insertPart("# A\n\n- a\n", "N", 3)!.text).toContain("\n# N\n");
    expect(insertPart("# A\n\n- a\n", "N", 3)!.text).not.toContain("## N");
  });
  it("## into an H2 book", () => {
    expect(insertPart("## A\n\n- a\n", "N", 3)!.text).toContain("\n## N\n");
  });
  it("## into a book with no Part yet", () => {
    expect(insertPart("- a\n- b\n", "N", 1)!.text).toBe("- a\n\n## N\n\n- b\n");
    expect(insertPart("- a\n", "N", 99)!.text).toBe("- a\n\n## N\n");
  });
  it("insertPartBelow follows the book too", () => {
    expect(insertPartBelow("# A\n\n- a\n", "N", 2)!.text).toContain("# N");
    expect(insertPartBelow("# A\n\n- a\n", "N", 2)!.text).not.toContain("## N");
    expect(insertPartBelow("- a\n", "N", 0)!.text).toBe("- a\n\n## N\n");
    expect(insertPartBelow("## A\n\n- a\n", "N", 2)!.text).toContain("## N");
  });
  it("the new Part is read back", () => {
    expect(partTitles(insertPart("# A\n\n- a\n", "N", 3)!.text)).toEqual(["A", "N"]);
  });
});

describe("renamePart keeps the heading level", () => {
  it("# stays #, ## stays ##", () => {
    expect(renamePart("# A\n- a\n", 0, "B")).toBe("# B\n- a\n");
    expect(renamePart("## A\n- a\n", 0, "B")).toBe("## B\n- a\n");
  });
  it("works in a mixed book", () => {
    const t = "# A\n\n## B\n";
    expect(renamePart(t, 2, "X")).toBe("# A\n\n## X\n");
    expect(renamePart(t, 0, "Y")).toBe("# Y\n\n## B\n");
  });
});

describe("convertSummary", () => {
  const conv = (s: string) => convertSummary({ summary: s, exists: () => true }).text;
  it("turns `# Part` into `## Part` and still drops `# Summary`", () => {
    const out = conv("# Summary\n\n- [A](./a.md)\n\n# Part One\n\n- [B](./b.md)\n");
    expect(out).toContain("\n## Part One\n");
    expect(out).not.toMatch(/^# /m);
    expect(out).not.toContain("Summary");
    expect(partTitles(out)).toEqual(["Part One"]);
  });
});
