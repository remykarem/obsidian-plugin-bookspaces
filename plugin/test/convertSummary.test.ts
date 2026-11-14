import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { convertSummary } from "../src/convertSummary";
import { parseSyllabus, walkEntries, type Entry } from "../src/parser";

const dir = new URL("./fixtures/summaries/", import.meta.url);
const HEADER = (t: string) => `---\nsyllabusVersion: 1\nsyllabusTitle: "${t}"\n---\n\n`;
const yes = () => true;
const conv = (summary: string, exists: (p: string) => boolean = yes, pages?: string[]) =>
  convertSummary({ summary, title: "Book", exists, pages });
const body = (summary: string) => conv(summary).text.slice(HEADER("Book").length);
const entries = (text: string): Entry[] => {
  const out: Entry[] = [];
  walkEntries(parseSyllabus(text).nodes, (e) => out.push(e));
  return out;
};

describe("convertSummary rules", () => {
  it("starts with the frontmatter and drops # Summary", () => {
    const r = conv("# Summary\n\n- [A](./a.md)\n");
    expect(r.text).toBe(HEADER("Book") + "- [A](./a.md)\n");
  });
  it("sanitises the title", () => {
    expect(convertSummary({ summary: "", title: 'My "Book"\\', exists: yes }).text).toBe(HEADER("My Book"));
  });
  it("turns [Stub]() into a plain stub, keeping bullet and indent", () => {
    expect(body("- [Stub]()\n  * [Child]()\n")).toBe("- Stub\n  * Child\n");
  });
  it("gives an empty stub title a name", () => {
    expect(body("- []()\n")).toBe("- Untitled\n");
  });
  it("turns bare prefix and suffix links into entries", () => {
    expect(body("[Preface](./p.md)\n\n- [A](./a.md)\n\n[Epilogue]()\n")).toBe("- [Preface](./p.md)\n\n- [A](./a.md)\n\n- Epilogue\n");
  });
  it("keeps parts, separators and blank lines", () => {
    const src = "# Summary\n\n- [A](./a.md)\n\n---\n\n# Part\n\n- [B](./b.md)\n";
    expect(body(src)).toBe("- [A](./a.md)\n\n---\n\n# Part\n\n- [B](./b.md)\n");
  });
  it("only drops the first # Summary, and only before any content", () => {
    expect(body("# Part\n# Summary\n")).toBe("# Part\n# Summary\n");
  });
  it("keeps tabs, mixed indents and nesting", () => {
    const src = "- [A](./a.md)\n\t- [B](./b.md)\n\t\t- [C]()\n  - [D](./d.md)\n";
    const out = conv(src);
    expect(out.text.endsWith("- [A](./a.md)\n\t- [B](./b.md)\n\t\t- C\n  - [D](./d.md)\n")).toBe(true);
    const es = entries(out.text);
    expect(es).toHaveLength(4);
    expect(es[0].children.map((c) => c.title)).toEqual(["B", "D"]);
    expect(out.warnings.some((w) => w.includes("mixed indent"))).toBe(true);
  });
  it("handles CRLF", () => {
    const out = conv("# Summary\r\n\r\n- [A](./a.md)\r\n- [S]()\r\n").text;
    expect(out).not.toContain("\r");
    expect(out.endsWith("- [A](./a.md)\n- S\n")).toBe(true);
  });
  it("strips a BOM", () => {
    expect(body("﻿# Summary\n- [A](./a.md)\n")).toBe("- [A](./a.md)\n");
  });
  it("copies fenced code and HTML comments untouched", () => {
    const src = "- [A](./a.md)\n```\n- [X]()\n# Summary\n```\n<!--\n- [Y]()\n-->\n- [B]()\n";
    const r = conv(src);
    expect(r.entries).toBe(2);
    expect(r.text).toContain("```\n- [X]()\n# Summary\n```\n<!--\n- [Y]()\n-->\n- B\n");
  });
  it("copes with titles holding brackets, pipes, quotes and parentheses", () => {
    const src = '- [Arrays [1D] | "quoted"](./arrays.md)\n- [Fn (x)]()\n- [a|b]()\n- [P](./a_(b).md)\n';
    const out = conv(src);
    expect(out.text.endsWith('- [Arrays [1D] | "quoted"](./arrays.md)\n- Fn (x)\n- a|b\n- [P](./a_(b).md)\n')).toBe(true);
    const es = entries(out.text);
    expect(es.map((e) => e.title)).toEqual(['Arrays [1D] | "quoted"', "Fn (x)", "a|b", "P"]);
    expect(es[3].target).toEqual({ kind: "md", path: "./a_(b).md" });
  });
  it("keeps link paths as written (spaces, %20, unicode)", () => {
    const src = "- [A](./my%20page.md)\n- [B](./é/日本.md)\n- [C](<./a b.md>)\n";
    expect(body(src)).toBe(src);
  });
  it("empty and only-title input give an empty book", () => {
    expect(conv("").text).toBe(HEADER("Book"));
    expect(conv("# Summary\n").entries).toBe(0);
  });
});

describe("convertSummary problem reports", () => {
  it("reports missing files, decoding and ignoring anchors", () => {
    const exists = (p: string) => p === "my page.md" || p === "ok.md";
    const r = conv("- [A](./my%20page.md#x)\n- [B](./ok.md)\n- [C](./gone.md)\n- [Web](https://x.org/a.md)\n", exists);
    expect(r.warnings).toEqual([expect.stringMatching(/1 links to missing files.*C -> \.\/gone\.md/)]);
  });
  it("reports duplicates by resolved path", () => {
    const r = conv("- [A](./a.md)\n- [A2](a.md)\n- [S]()\n- [S]()\n");
    expect(r.warnings).toEqual([expect.stringMatching(/1 duplicate entries kept: A2/)]);
    expect(r.entries).toBe(4);
  });
  it("reports orphan pages, ignoring SUMMARY, SYLLABUS and hidden files", () => {
    const pages = ["a.md", "b.md", "SUMMARY.md", "SYLLABUS.md", ".trash/x.md", "sub/c.md"];
    const r = conv("- [A](./a.md)\n", yes, pages);
    expect(r.warnings).toEqual([expect.stringMatching(/2 pages no entry links to.*b\.md, sub\/c\.md/)]);
  });
  it("reports stray lines but keeps them", () => {
    const r = conv("- [A](./a.md)\n## Sub heading\n");
    expect(r.text).toContain("## Sub heading");
    expect(r.warnings).toEqual([expect.stringMatching(/1 lines are not list items/)]);
  });
  it("never throws on missing-everything input", () => {
    const r = conv("- [A](./a.md)\n- [B](./b.md)\n", () => false);
    expect(r.entries).toBe(2);
    expect(parseSyllabus(r.text).nodes).toHaveLength(2);
  });
});

const fixtures = readdirSync(dir).filter((n) => n.endsWith(".SUMMARY.md"));

describe("real mdBook SUMMARY.md files", () => {
  it("has the 20 books", () => expect(fixtures).toHaveLength(20));
  for (const name of fixtures) {
    it(`${name}: valid book, entry count preserved`, () => {
      const src = readFileSync(new URL(name, dir), "utf8");
      const expected = src.split(/\r?\n/).filter((l) => /^[ \t]*[-*+][ \t]+\S/.test(l) || /^\[.*\]\(.*\)\s*$/.test(l)).length;
      const r = conv(src);
      const book = parseSyllabus(r.text);
      expect(entries(r.text)).toHaveLength(expected);
      expect(r.entries).toBe(expected);
      expect(book.options.title).toBe("Book");
      // Only `## Sub heading` lines (kept as in the Python script) may be unparsed.
      for (const w of book.warnings) expect(w).toMatch(/not understood, ignored: ##? /);
      expect(r.text).not.toMatch(/\[[^\]]*\]\(\)/);
    });
  }
  it("cybersecurity matches the checked-in converted fixture's counts", () => {
    const r = conv(readFileSync(new URL("cybersecurity-book.SUMMARY.md", dir), "utf8"));
    const es = entries(r.text);
    expect(es).toHaveLength(99);
    expect(es.filter((e) => e.target === null)).toHaveLength(51);
    expect(r.stubs).toBe(51);
  });
});

describe("fuzz", () => {
  const pieces = ["- [A](./a.md)", "  - [B]()", "\t- [C](./c%20d.md)", "    * Plain", "# Part", "---", "", "[Bare](./x.md)", "[Draft]()",
    "- [T [x]](./t.md)", "- [é](./é.md)", "   + [P](./a_(b).md)", "text line", "- ", "-   [S]()  "];
  it("random inputs never crash, parse, and keep the entry count", () => {
    let seed = 12345;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % n);
    for (let i = 0; i < 400; i++) {
      const lines = Array.from({ length: rnd(25) }, () => pieces[rnd(pieces.length)]);
      const src = lines.join(rnd(2) ? "\n" : "\r\n");
      const r = conv(src, () => rnd(2) === 0);
      const book = parseSyllabus(r.text);
      const expected = lines.filter((l) => /^[ \t]*[-*+][ \t]+/.test(l) || l.startsWith("[")).length;
      expect(r.entries).toBe(expected);
      expect(entries(r.text).length).toBe(expected);
      expect(book.options.version).toBe(1);
      for (const w of book.warnings) expect(w).toMatch(/not understood/);
    }
  });
});
