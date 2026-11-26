import { describe, expect, it } from "vitest";
import { parseNote } from "../../src/explode/explodeParse";
import { choiceLabel, levelChoices, planSplit } from "../../src/split/splitPlan";

const GUIDE = "# Guide\n\nintro\n\n## A\n\na text\n\n### A1\n\ndeep\n\n## B\n\n## C\n\nc text\n";
const plan = (text: string, level: number, existing: string[] = []) => planSplit(parseNote(text), level, existing);

describe("levelChoices", () => {
  it("offers only levels with two or more headings, with counts", () => {
    const c = levelChoices(parseNote(GUIDE));
    expect(c).toEqual([{ level: 2, count: 3 }]);
    expect(choiceLabel(c[0])).toBe("H2 (3 sections)");
  });
  it("offers nothing for 0 or 1 headings per level", () => {
    expect(levelChoices(parseNote("text"))).toEqual([]);
    expect(levelChoices(parseNote("# A\n## B\n### C"))).toEqual([]);
  });
  it("ignores code fences, frontmatter and indented code", () => {
    const t = "---\n# fm\n# fm2\n---\n## A\n```\n## x\n## y\n```\n    ## indented\n    ## indented\n";
    expect(levelChoices(parseNote(t))).toEqual([]);
  });
});

describe("planSplit", () => {
  it("makes one page per heading, dropping the heading line, intro and H1", () => {
    expect(plan(GUIDE, 2)).toEqual([
      { fileName: "A.md", title: "A", content: "a text\n\n### A1\n\ndeep\n" },
      { fileName: "B.md", title: "B", content: "" },
      { fileName: "C.md", title: "C", content: "c text\n" },
    ]);
  });
  it("ends a section at a lower-numbered heading and leaves that content out", () => {
    const f = plan("## A\na\n# Top\nlost\n## B\nb\n", 2);
    expect(f.map((x) => [x.fileName, x.content])).toEqual([["A.md", "a\n"], ["B.md", "b\n"]]);
  });
  it("ignores headings in code and frontmatter when splitting", () => {
    const f = plan("---\n## fm\n---\n## A\n```\n## no\n```\n## B\n", 2);
    expect(f.map((x) => x.fileName)).toEqual(["A.md", "B.md"]);
    expect(f[0].content).toBe("```\n## no\n```\n");
  });
  it("cleans the heading text into the name", () => {
    const f = plan("## **Bold** [link](http://x) `code`\n## [[Wiki|Alias]] a/b: c?\n", 2);
    expect(f.map((x) => x.fileName)).toEqual(["Bold link code.md", "Alias ab c.md"]);
  });
  it("numbers clashes with existing files and among new pages, ignoring case", () => {
    const f = plan("## Example\n## Example\n## example\n## Other\n", 2, ["EXAMPLE.md", "Example 2.md"]);
    expect(f.map((x) => x.fileName)).toEqual(["Example 3.md", "Example 4.md", "example 5.md", "Other.md"]);
  });
  it("calls an empty heading Untitled", () => {
    expect(plan("##\n## \n", 2).map((x) => x.fileName)).toEqual(["Untitled.md", "Untitled 2.md"]);
  });
  it("never produces BOOKSPACE.md when reserved", () => {
    expect(plan("## Bookspace\n## x\n", 2, ["BOOKSPACE.md"]).map((x) => x.fileName)).toEqual(["Bookspace 2.md", "x.md"]);
  });
  it("normalises CRLF", () => {
    expect(plan("## A\r\nx\r\n## B\r\n", 2)[0].content).toBe("x\n");
  });
});
