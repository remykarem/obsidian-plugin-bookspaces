import { describe, expect, it } from "vitest";
import { isSeedable, naturalCompare, sanitiseTitle, syllabusHeader } from "../src/newBook";
import { parseSyllabus, walkEntries, type Entry } from "../src/parser";
import { seedFromFolder } from "../src/seedFromFolder";

const H = (t: string) => `---\nsyllabusVersion: 1\nsyllabusTitle: "${t}"\n---\n\n`;
const seed = (paths: string[], root = "", name = "Book") => seedFromFolder(paths, root, name);
const entries = (text: string): Entry[] => {
  const out: Entry[] = [];
  walkEntries(parseSyllabus(text).nodes, (e) => out.push(e));
  return out;
};
/** Seeded text parses cleanly and lists exactly `n` entries. */
function check(text: string, n: number): void {
  const book = parseSyllabus(text);
  expect(book.warnings).toEqual([]);
  expect(book.options.version).toBe(1);
  expect(entries(text)).toHaveLength(n);
}

describe("newBook helpers", () => {
  it("header and sanitising", () => {
    expect(syllabusHeader('A "b" \\c')).toBe(H("A b c"));
    expect(sanitiseTitle("x\ny")).toBe("x y");
  });
  it("natural order", () => {
    expect(["10", "2", "1", "b", "A"].sort(naturalCompare)).toEqual(["1", "2", "10", "A", "b"]);
  });
  it("seedable files", () => {
    expect(isSeedable("a.md")).toBe(true);
    expect(isSeedable("A.MD")).toBe(true);
    for (const p of ["SYLLABUS.md", "x/SYLLABUS.md", "SUMMARY.md", "src/summary.md", ".hidden.md", ".git/a.md", "a/.b/c.md", "img.png", "a.txt"]) {
      expect(isSeedable(p), p).toBe(false);
    }
  });
});

describe("seedFromFolder", () => {
  it("empty folder gives just the header", () => {
    expect(seed([])).toBe(H("Book"));
    check(seed([]), 0);
  });
  it("only SUMMARY.md / SYLLABUS.md / non-notes gives just the header", () => {
    expect(seed(["SUMMARY.md", "pic.png", ".x.md", "notes.txt"])).toBe(H("Book"));
  });
  it("root notes come first as wikilinks, in natural order", () => {
    const t = seed(["Book/10 ten.md", "Book/2 two.md", "Book/1 one.md", "Book/SUMMARY.md"], "Book");
    expect(t).toBe(H("Book") + "- [[1 one]]\n- [[2 two]]\n- [[10 ten]]\n");
    check(t, 3);
  });
  it("subfolders become parts after root notes, one blank line between", () => {
    const t = seed(["a.md", "Zed/z.md", "Alpha/a1.md", "Alpha/a2.md"]);
    expect(t).toBe(H("Book") + "- [[a]]\n\n# Alpha\n\n- [[a1]]\n- [[a2]]\n\n# Zed\n\n- [[z]]\n");
    const book = parseSyllabus(t);
    expect(book.nodes.filter((n) => n.type === "part").map((n) => (n as { title: string }).title)).toEqual(["Alpha", "Zed"]);
    check(t, 4);
  });
  it("only subfolders: no leading blank block", () => {
    expect(seed(["P/a.md"])).toBe(H("Book") + "# P\n\n- [[a]]\n");
  });
  it("numeric folder order", () => {
    const t = seed(["10 x/a.md", "2 y/b.md"]);
    expect(t.indexOf("# 2 y")).toBeLessThan(t.indexOf("# 10 x"));
  });
  it("deeper folder with an index note nests under it", () => {
    const t = seed(["P/intro.md", "P/Group/Group.md", "P/Group/b.md", "P/Group/c.md"]);
    expect(t).toBe(H("Book") + "# P\n\n- [[intro]]\n- [[Group]]\n  - [[b]]\n  - [[c]]\n");
    const e = entries(t);
    expect(e[1].children.map((c) => c.title)).toEqual(["b", "c"]);
    check(t, 4);
  });
  it("index.md and README.md also act as index notes (name match wins)", () => {
    expect(seed(["P/G/index.md", "P/G/z.md"])).toContain("- [[index]]\n  - [[z]]");
    expect(seed(["P/G/README.md", "P/G/z.md"])).toContain("- [[README]]\n  - [[z]]");
    expect(seed(["P/G/index.md", "P/G/G.md"])).toContain("- [[G]]\n  - [[index]]");
  });
  it("deeper folder without an index note becomes a plain group entry", () => {
    const t = seed(["P/Group/b.md", "P/Group/Sub/c.md"]);
    expect(t).toBe(H("Book") + "# P\n\n- Group\n  - [[b]]\n  - Sub\n    - [[c]]\n");
    const e = entries(t);
    expect(e[0].target).toBeNull();
    check(t, 4);
  });
  it("a part's own index note goes first", () => {
    const t = seed(["P/a.md", "P/P.md"]);
    expect(t).toBe(H("Book") + "# P\n\n- [[P]]\n- [[a]]\n");
  });
  it("folders with no notes are skipped; a folder with only deeper notes still counts", () => {
    expect(seed(["Empty/pic.png", "A/.hid/x.md"])).toBe(H("Book"));
    expect(seed(["A/B/c.md"])).toBe(H("Book") + "# A\n\n- B\n  - [[c]]\n");
  });
  it("skips sub-books (folders with their own SYLLABUS.md)", () => {
    const t = seed(["Other/SYLLABUS.md", "Other/x.md", "Keep/y.md", "Keep/Inner/SYLLABUS.md", "Keep/Inner/z.md"]);
    expect(t).toBe(H("Book") + "# Keep\n\n- [[y]]\n");
  });
  it("works for a book root inside the vault; ignores files outside it", () => {
    const t = seed(["Other/x.md", "Lib/Book/a.md", "Lib/Book/Sub/b.md", "Lib/Bookish/c.md"], "Lib/Book");
    expect(t).toBe(H("Book") + "- [[a]]\n\n# Sub\n\n- [[b]]\n");
  });
  it("unicode, spaces and parentheses stay in wikilinks", () => {
    const t = seed(["Café/日本語 notes.md", "Café/Idea (v2).md", "naïve – dash.md"]);
    expect(t).toContain("- [[naïve – dash]]");
    expect(t).toContain("- [[Idea (v2)]]");
    expect(t).toContain("- [[日本語 notes]]");
    check(t, 3);
    expect(entries(t).map((e) => e.title)).toEqual(["naïve – dash", "Idea (v2)", "日本語 notes"]);
  });
  it("sorts case-insensitively and numerically", () => {
    const t = seed(["b.md", "A.md", "a10.md", "a9.md"]);
    expect(entries(t).map((e) => e.title)).toEqual(["A", "a9", "a10", "b"]);
  });
  it("duplicate base names use the full path with the name as title", () => {
    const t = seed(["P/x.md", "Q/x.md", "y.md"]);
    expect(t).toContain("- [[P/x|x]]");
    expect(t).toContain("- [[Q/x|x]]");
    expect(t).toContain("- [[y]]");
    expect(entries(t).map((e) => e.title)).toEqual(["y", "x", "x"]);
    check(t, 3);
  });
  it("names a wikilink cannot hold fall back to a link-safe Markdown link", () => {
    const t = seed(["Lib/Book/a [draft].md", "Lib/Book/Sub/b#1 (x).md", "Lib/Book/p|q.md"], "Lib/Book");
    expect(t).toContain("- [a [draft]](./a%20%5Bdraft%5D.md)");
    expect(t).toContain("[b#1 (x)](./Sub/b%231%20%28x%29.md)");
    const es = entries(t);
    expect(es).toHaveLength(3);
    expect(es.find((e) => e.title === "a [draft]")?.target).toEqual({ kind: "md", path: "./a%20%5Bdraft%5D.md" });
    expect(parseSyllabus(t).warnings).toEqual([]);
  });
  it("is deterministic regardless of input order", () => {
    const paths = ["z/a.md", "a.md", "m/b.md", "m/n/c.md", "m/d.md"];
    expect(seed([...paths].reverse())).toBe(seed(paths));
  });
  it("sanitises the book title", () => {
    expect(seed([], "", 'Q"uote').startsWith(H("Quote"))).toBe(true);
  });
  it("a large generated tree round-trips with the expected entry count", () => {
    const paths: string[] = [];
    for (let p = 0; p < 6; p++) for (let g = 0; g < 4; g++) for (let f = 0; f < 5; f++) paths.push(`Part ${p}/Group ${g}/note ${f}.md`);
    check(seed(paths), 6 * 4 * (5 + 1));
  });
});

describe("fuzz", () => {
  it("random trees: no crash, parses with no unparsed lines, one entry per note (plus plain groups)", () => {
    let seedN = 99;
    const rnd = (n: number) => ((seedN = (seedN * 1103515245 + 12345) & 0x7fffffff), seedN % n);
    const names = ["a", "B", "10", "2", "é", "x y", "(p)", "[q]", "n#1", "r|s", "index", "readme", ".h", "SUMMARY", "SYLLABUS"];
    for (let i = 0; i < 300; i++) {
      const paths = new Set<string>();
      for (let k = rnd(15); k > 0; k--) {
        const depth = rnd(4);
        const segs = Array.from({ length: depth }, () => names[rnd(names.length)]);
        paths.add([...segs, names[rnd(names.length)] + (rnd(5) ? ".md" : ".png")].join("/"));
      }
      const root = "";
      const text = seed([...paths], root);
      const book = parseSyllabus(text);
      expect(book.warnings).toEqual([]);
      expect(text.startsWith(H("Book"))).toBe(true);
      const notes = [...paths].filter((p) => isSeedable(p) && !p.split("/").slice(0, -1).some((_, j, a) => paths.has(a.slice(0, j + 1).join("/") + "/SYLLABUS.md")));
      const linked = entries(text).filter((e) => e.target);
      expect(linked).toHaveLength(notes.length);
    }
  });
});
