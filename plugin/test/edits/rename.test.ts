import { describe, expect, it } from "vitest";
import { renamePart, renameStub } from "../../src/edits/edits";
import { cleanPartTitle } from "../../src/edits/editOps/rename";
import { moveFlip, partKeyAt } from "../../src/edits/renameKeys";
import { parseBookspace, walkEntries } from "../../src/core/parser";

const BOOK = "- intro\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# B\n\n- b1\n";

describe("renamePart", () => {
  it("rewrites only the heading line", () => {
    expect(renamePart(BOOK, 2, "Alpha")).toBe(BOOK.replace("# A\n", "# Alpha\n"));
  });
  it("trims and collapses whitespace and newlines", () => {
    expect(renamePart(BOOK, 2, "  Al \n\t pha  ")).toBe(BOOK.replace("# A\n", "# Al pha\n"));
  });
  it("strips typed # and spaces", () => {
    expect(renamePart(BOOK, 2, "## Foo")).toBe(BOOK.replace("# A\n", "# Foo\n"));
    expect(renamePart(BOOK, 2, "# # \t Foo #")).toBe(BOOK.replace("# A\n", "# Foo #\n"));
  });
  it("rejects empty, whitespace-only, only-# and no-op", () => {
    for (const t of ["", "   ", "\n\t", "#", "###  ", "A", " A ", "# A"]) expect(renamePart(BOOK, 2, t)).toBeNull();
  });
  it("keeps a title of only dashes: it is still a part, not a separator", () => {
    const r = renamePart(BOOK, 2, "---")!;
    expect(r).toContain("# ---\n");
    const nodes = parseBookspace(r).nodes;
    expect(nodes.filter((n) => n.type === "part").map((n) => n.type === "part" && n.title)).toEqual(["---", "B"]);
    expect(nodes.filter((n) => n.type === "separator")).toHaveLength(1);
  });
  it("preserves CRLF, mixed endings and a missing final newline", () => {
    expect(renamePart("# A\r\n- a\r\n# B", 0, "Z")).toBe("# Z\r\n- a\r\n# B");
    expect(renamePart("- x\n# A\r\n- a\n# B", 1, "Z")).toBe("- x\n# Z\r\n- a\n# B");
  });
  it("normalises tab marker and drops trailing whitespace", () => {
    expect(renamePart("#\tA  \t\n- a\n", 0, "B")).toBe("# B\n- a\n");
  });
  it("accepts brackets, pipes, quotes, emoji and very long titles", () => {
    for (const t of ["[[x|y]] [z](u)", '"q" | `c` *s*', "🚀 Launch", "x".repeat(5000), "a: b # c", "- item", "<!-- c"]) {
      const r = renamePart(BOOK, 2, t)!;
      const p = parseBookspace(r).nodes.filter((n) => n.type === "part");
      expect(p[0].type === "part" && p[0].title).toBe(cleanPartTitle(t));
      expect(p).toHaveLength(2);
    }
  });
  it("refuses a line inside a fence, a comment, frontmatter, or that is not a part", () => {
    const t = "---\n# fm\n---\n```\n# fenced\n```\n<!--\n# c\n-->\n- e\n### deeper\n# P\n";
    for (const line of [1, 4, 7, 9, 10, 99, -1]) expect(renamePart(t, line, "X")).toBeNull();
    expect(renamePart(t, 11, "X")).toBe(t.replace("# P", "# X"));
  });
  it("allows duplicate titles", () => {
    const t = "# A\n# B\n";
    expect(renamePart(t, 1, "A")).toBe("# A\n# A\n");
  });
});

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe("renamePart fuzz", () => {
  const PIECES = ["# P", "# Q r", "- e", "  - c", "---", "```", "# fenced", "<!--", "-->", "", "## h", "[[x]]", "- [[y]]"];
  it("changes exactly the heading line and nothing else in the parse", () => {
    const rand = rng(7);
    let done = 0;
    for (let n = 0; n < 400; n++) {
      const eol = rand() < 0.3 ? "\r\n" : "\n";
      const lines = Array.from({ length: 3 + Math.floor(rand() * 15) }, () => PIECES[Math.floor(rand() * PIECES.length)]);
      const text = lines.join(eol);
      const book = parseBookspace(text);
      for (const part of book.nodes.filter((x) => x.type === "part")) {
        const out = renamePart(text, part.line, "Renamed! " + n);
        expect(out).not.toBeNull();
        const a = text.split(/\r?\n/), b = out!.split(/\r?\n/);
        expect(b).toHaveLength(a.length);
        expect(a.flatMap((l, i) => (l === b[i] ? [] : [i]))).toEqual([part.line]);
        expect(out!.includes("\r\n")).toBe(eol === "\r\n");
        const nb = parseBookspace(out!);
        const strip = (x: typeof book) => JSON.stringify(x.nodes.map((m) => (m.line === part.line && m.type === "part" ? { ...m, title: "" } : m)));
        expect(strip(nb)).toBe(strip(book));
        let c1 = 0, c2 = 0;
        walkEntries(book.nodes, () => c1++);
        walkEntries(nb.nodes, () => c2++);
        expect(c2).toBe(c1);
        done++;
      }
    }
    expect(done).toBeGreaterThan(100);
  });
});

describe("saved flips on rename", () => {
  const T = "# A\n- a\n# B\n- b\n# A\n- c\n";
  it("partKeyAt uses the title and the number of parts before", () => {
    expect([0, 2, 4].map((l) => partKeyAt(T, l))).toEqual(["part:A", "part:B~1", "part:A~2"]);
    expect(partKeyAt(T, 1)).toBeNull();
  });
  it("a collapsed part keeps its flip under the new key; others and entries are untouched", () => {
    const flips = new Set(["part:B~1", "part:A", "/a", "/b"]);
    const next = moveFlip(flips, "part:B~1", "part:Beta~1");
    expect([...next].sort()).toEqual(["/a", "/b", "part:A", "part:Beta~1"]);
    expect(flips.has("part:B~1")).toBe(true); // input not mutated
  });
  it("duplicate titles: renaming the second one moves only its own flip", () => {
    const flips = new Set(["part:A", "part:A~2"]);
    const after = renamePart(T, 4, "Z")!;
    const next = moveFlip(flips, partKeyAt(T, 4)!, partKeyAt(after, 4)!);
    expect([...next].sort()).toEqual(["part:A", "part:Z~2"]);
  });
  it("an unflipped part does not inherit a stale flip at the new key", () => {
    expect([...moveFlip(new Set(["part:Z~1"]), "part:B~1", "part:Z~1")]).toEqual([]);
  });
  it("a part whose title is another part's title keeps both distinct", () => {
    const after = renamePart(T, 2, "A")!;
    expect(partKeyAt(after, 2)).toBe("part:A~1");
    expect(partKeyAt(after, 0)).toBe("part:A");
  });
  it("a title containing / or ~ does not confuse the move", () => {
    const flips = new Set(["part:A", "part:A/x~1"]);
    expect([...moveFlip(flips, "part:A", "part:Q")].sort()).toEqual(["part:A/x~1", "part:Q"]);
  });
});

describe("renameStub", () => {
  const T = "- intro\n- [[Linked]]\n- Plain stub\n  - nested stub\n";
  it("retitles a plain stub, leaving other lines byte-for-byte", () => {
    expect(renameStub(T, 2, "  Fresh \n name ")).toBe(T.replace("Plain stub", "Fresh name"));
  });
  it("keeps indentation, marker and CRLF", () => {
    const t = "- a\r\n\t*   Old\r\n- b";
    expect(renameStub(t, 1, "New")).toBe("- a\r\n\t*   New\r\n- b");
    const u = "- top\n  + Old\n";
    expect(renameStub(u, 1, "New")).toBe("- top\n  + New\n");
  });
  it("renames a nested stub too", () => {
    expect(renameStub(T, 3, "Kid")).toBe(T.replace("nested stub", "Kid"));
  });
  it("is null for a linked entry, an empty title, the same title, or a bad line", () => {
    expect(renameStub(T, 1, "X")).toBeNull();
    expect(renameStub("- [L](./l.md)\n", 0, "X")).toBeNull();
    expect(renameStub(T, 2, "   ")).toBeNull();
    expect(renameStub(T, 2, " Plain   stub ")).toBeNull();
    expect(renameStub(T, 99, "X")).toBeNull();
  });
});
