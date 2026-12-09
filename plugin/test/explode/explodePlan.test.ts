import { describe, expect, it } from "vitest";
import { offeredLevels, parseNote } from "../../src/explode/explodeParse";
import { planExplode, planSummary, previewBody, renderBookspace, bookspaceText, type ExplodePlan } from "../../src/explode/explodePlan";
import { parseBookspace, walkEntries } from "../../src/core/parser";

const H = "---\nbookspaceVersion: 1\n---\n\n";

function plan(text: string, level: number, noteName = "Note", dir = "", existing: string[] = []): ExplodePlan {
  const note = parseNote(text);
  const o = offeredLevels(note)!;
  return planExplode({ note, level, partLevel: o.part, noteName, dir, existing });
}
const paths = (p: ExplodePlan) => p.files.map((f) => f.path);
const content = (p: ExplodePlan, path: string) => p.files.find((f) => f.path === path)?.content;

const EX1 = "# Heading 1\n\n## Heading 1.1\n\nhello\n\n## Heading 1.2\n\nworld\n";
const EX2 = `# Heading 1

## Heading 1.1

hello

### Heading 1.1.2
whatsupp

### Heading 1.1.3
wazzup

## Heading 1.2
world

### Heading 1.2.1
haii
`;

describe("the user's examples", () => {
  it("example 1, split at H2", () => {
    const p = plan(EX1, 2);
    expect(p.folders).toEqual(["Note", "Note/Heading 1"]);
    expect(p.files).toEqual([
      { path: "Note/Heading 1/Heading 1.1.md", title: "Heading 1.1", content: "hello\n" },
      { path: "Note/Heading 1/Heading 1.2.md", title: "Heading 1.2", content: "world\n" },
    ]);
    expect(p.manifestPath).toBe("Note/BOOKSPACE.md");
    expect(bookspaceText(p)).toBe(`${H}## Heading 1\n\n- [[Heading 1.1]]\n- [[Heading 1.2]]\n`);
    expect(planSummary(p)).toBe("2 pages, 0 stubs, 2 folders");
  });

  it("example 2, split at H3", () => {
    const p = plan(EX2, 3);
    expect(p.folders).toEqual(["Note", "Note/Heading 1", "Note/Heading 1/Heading 1.1", "Note/Heading 1/Heading 1.2"]);
    expect(p.files.map((f) => [f.path, f.content])).toEqual([
      ["Note/Heading 1/Heading 1.1.md", "hello\n"],
      ["Note/Heading 1/Heading 1.1/Heading 1.1.2.md", "whatsupp\n"],
      ["Note/Heading 1/Heading 1.1/Heading 1.1.3.md", "wazzup\n"],
      ["Note/Heading 1/Heading 1.2.md", "world\n"],
      ["Note/Heading 1/Heading 1.2/Heading 1.2.1.md", "haii\n"],
    ]);
    expect(bookspaceText(p)).toBe(
      `${H}## Heading 1\n\n- [[Heading 1.1]]\n  - [[Heading 1.1.2]]\n  - [[Heading 1.1.3]]\n- [[Heading 1.2]]\n  - [[Heading 1.2.1]]\n`,
    );
  });

  it("example 2, split at H2 keeps the H3 headings inside the pages", () => {
    const p = plan(EX2, 2);
    expect(content(p, "Note/Heading 1/Heading 1.1.md")).toBe("hello\n\n### Heading 1.1.2\nwhatsupp\n\n### Heading 1.1.3\nwazzup\n");
    expect(content(p, "Note/Heading 1/Heading 1.2.md")).toBe("world\n\n### Heading 1.2.1\nhaii\n");
    expect(p.folders).toEqual(["Note", "Note/Heading 1"]);
  });
});

describe("stubs, intro text and preamble", () => {
  it("a heading with only sub-headings is a plain stub whose children sit in its folder", () => {
    const p = plan("# P\n\n## Group\n\n### Kid\n\nx\n\n## Empty\n", 3);
    expect(paths(p)).toEqual(["Note/P/Group/Kid.md"]);
    expect(p.folders).toEqual(["Note", "Note/P", "Note/P/Group"]);
    expect(bookspaceText(p)).toBe(`${H}## P\n\n- Group\n  - [[Kid]]\n- Empty\n`);
    expect(p.stubs).toBe(2);
  });

  it("text under a Part heading becomes the first page of the Part, named after it", () => {
    const p = plan("# Part\n\nintro\n\n## Sub\n\nbody\n", 2);
    expect(paths(p)).toEqual(["Note/Part/Part.md", "Note/Part/Sub.md"]);
    expect(bookspaceText(p)).toBe(`${H}## Part\n\n- [[Part]]\n- [[Sub]]\n`);
  });

  it("text before any heading is a note named after the original, listed first", () => {
    const p = plan("preface\n\n# Part\n\n## Sub\n\nbody\n", 2, "My note");
    expect(paths(p)).toEqual(["My note/My note.md", "My note/Part/Sub.md"]);
    expect(bookspaceText(p)).toBe(`${H}- [[My note]]\n\n## Part\n\n- [[Sub]]\n`);
  });

  it("blank preamble and blank intro make no page; a Part with nothing keeps its heading but no folder", () => {
    const p = plan("\n\n# A\n\n## S\n\nx\n\n# B\n", 2);
    expect(paths(p)).toEqual(["Note/A/S.md"]);
    expect(p.folders).toEqual(["Note", "Note/A"]);
    expect(bookspaceText(p)).toBe(`${H}## A\n\n- [[S]]\n\n## B\n`);
  });

  it("lists, tables, code, quotes and images count as content", () => {
    for (const body of ["- a", "| a |\n|---|", "```\ncode\n```", "> q", "![i](x.png)", "---"]) {
      expect(plan(`# P\n\n## S\n\n${body}\n`, 2).files).toHaveLength(1);
    }
  });
});

describe("structure", () => {
  it("makes a folder per Part, each with its own entries", () => {
    const p = plan("# One\n\n## a\n\nx\n\n# Two\n\n## b\n\ny\n", 2);
    expect(paths(p)).toEqual(["Note/One/a.md", "Note/Two/b.md"]);
    expect(bookspaceText(p)).toBe(`${H}## One\n\n- [[a]]\n\n## Two\n\n- [[b]]\n`);
  });

  it("puts headings above the first Part before it, at the top level", () => {
    const p = plan("## Early\n\ne\n\n# Part\n\n## Sub\n\ns\n", 2);
    expect(paths(p)).toEqual(["Note/Early.md", "Note/Part/Sub.md"]);
    expect(bookspaceText(p)).toBe(`${H}- [[Early]]\n\n## Part\n\n- [[Sub]]\n`);
  });

  it("uses the shallowest level as the Part level when there is no H1", () => {
    const p = plan("## Part\n\n### Sub\n\nx\n", 3);
    expect(bookspaceText(p)).toBe(`${H}## Part\n\n- [[Sub]]\n`);
  });

  it("nests a skipped level under the nearest shallower heading", () => {
    const p = plan("# P\n\n## A\n\na\n\n#### Deep\n\nd\n\n## B\n\nb\n", 4);
    expect(bookspaceText(p)).toBe(`${H}## P\n\n- [[A]]\n  - [[Deep]]\n- [[B]]\n`);
    expect(paths(p)).toEqual(["Note/P/A.md", "Note/P/A/Deep.md", "Note/P/B.md"]);
  });

  it("puts the note beside the folder of the same name when it has children and text", () => {
    const p = plan("# P\n\n## A\n\na\n\n### B\n\nb\n", 3, "Note", "Notes/Sub");
    expect(paths(p)).toEqual(["Notes/Sub/Note/P/A.md", "Notes/Sub/Note/P/A/B.md"]);
    expect(p.bookFolder).toBe("Notes/Sub/Note");
  });
});

describe("names", () => {
  it("drops forbidden characters and keeps the readable title in BOOKSPACE.md", () => {
    const p = plan('# P\n\n## a/b: c? "d" | #e ^f [g]\n\nx\n', 2);
    expect(paths(p)).toEqual(["Note/P/ab c d e f g.md"]);
    expect(bookspaceText(p)).toContain("- [[ab c d e f g]]");
  });

  it("gives empty titles the name Untitled", () => {
    const p = plan("# P\n\n##\n\nx\n\n## ##\n\ny\n", 2);
    expect(paths(p)).toEqual(["Note/P/Untitled.md", "Note/P/Untitled 2.md"]);
    expect(bookspaceText(p)).toContain("- [[Untitled]]\n- [[Untitled 2]]");
  });

  it("suffixes duplicates in one folder, ignoring case, and keeps same names in other folders", () => {
    const p = plan("# P\n\n## Same\n\n1\n\n## same\n\n2\n\n## SAME\n\n3\n\n# Q\n\n## Same\n\n4\n", 2);
    expect(paths(p)).toEqual(["Note/P/Same.md", "Note/P/same 2.md", "Note/P/SAME 3.md", "Note/Q/Same.md"]);
    // "Same" now exists twice in the plan, so those links carry their path
    expect(bookspaceText(p)).toContain("- [[Note/P/Same|Same]]");
    expect(bookspaceText(p)).toContain("- [[same 2]]");
  });

  it("does not let a page take the name BOOKSPACE at the book's top", () => {
    expect(paths(plan("## BOOKSPACE\n\nx\n\n# P\n\n## a\n\nb\n", 2))[0]).toBe("Note/BOOKSPACE 2.md");
  });

  it("handles emoji and very long titles", () => {
    const long = "x".repeat(300);
    const p = plan(`# P\n\n## 🚀 Launch\n\na\n\n## ${long}\n\nb\n`, 2);
    expect(paths(p)[0]).toBe("Note/P/🚀 Launch.md");
    expect(paths(p)[1].length).toBeLessThan(130);
  });

  it("gives the new book folder a number when the name is taken, in any case", () => {
    const p = plan(EX1, 2, "Note", "", ["note", "note/x.md"]);
    expect(p.bookFolder).toBe("Note 2");
    expect(plan(EX1, 2, "Note", "", ["Note", "Note 2/a.md"]).bookFolder).toBe("Note 3");
    expect(plan(EX1, 2, "Note", "A", ["A/Note.md"]).bookFolder).toBe("A/Note");
  });
});

describe("rendering", () => {
  it("writes whatever link style it is given", () => {
    const p = plan(EX1, 2);
    const md = renderBookspace(p, (path, title) => `[${title}](./${path.slice(5).split("/").map(encodeURIComponent).join("/")})`);
    expect(md).toBe(`${H}## Heading 1\n\n- [Heading 1.1](./Heading%201/Heading%201.1.md)\n- [Heading 1.2](./Heading%201/Heading%201.2.md)\n`);
  });

  it("qualifies a wikilink when the name exists elsewhere in the vault", () => {
    const p = plan(EX1, 2, "Note", "", ["Other/Heading 1.1.md"]);
    expect(bookspaceText(p, ["Other/Heading 1.1.md"])).toContain("- [[Note/Heading 1/Heading 1.1|Heading 1.1]]");
  });

  it("previews the first lines of the body", () => {
    expect(previewBody(`${H}a\nb\nc\n`, 2)).toBe("a\nb\n… (1 more lines)");
    expect(previewBody(`${H}a\n`)).toBe("a");
  });

  it("parses back cleanly with the right number of entries", () => {
    const p = plan(EX2, 3);
    const book = parseBookspace(bookspaceText(p));
    let n = 0;
    walkEntries(book.nodes, () => n++);
    expect(book.warnings).toEqual([]);
    expect(n).toBe(5);
  });
});
