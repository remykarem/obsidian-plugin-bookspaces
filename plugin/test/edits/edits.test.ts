import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addEntry,
  indent,
  insertPart,
  insertSeparator,
  linkEntry,
  makeStub,
  moveDown,
  moveUp,
  outdent,
  placeEntry,
  removeEntry,
  type EditResult,
} from "../../src/edits/edits";
import { parseBookspace, walkEntries, type Entry, type Node } from "../../src/core/parser";

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const DOC = [
  "---",
  "bookspaceVersion: 1",
  "---",
  "",
  "- [[Preface]]",
  "",
  "# Part A",
  "",
  "- [[A1]]",
  "  - [[A1a]]",
  "  - A1b",
  "    - [A1b1](./a1b1.md)",
  "- A2",
  "- [[A3|Three]]",
  "",
  "---",
  "",
  "# Part B",
  "- B1",
  "- B2",
  "",
].join("\n");

// ---------------------------------------------------------------- helpers

const split = (t: string) => t.split(/\r?\n/);
const lineOf = (t: string, needle: string, nth = 0) => {
  const hits = split(t)
    .map((l, i) => (l.includes(needle) ? i : -1))
    .filter((i) => i >= 0);
  return hits[nth];
};
const flat = (nodes: Node[]) => {
  const o: Entry[] = [];
  walkEntries(nodes, (e) => o.push(e));
  return o;
};
const key = (e: Entry) => `${e.title}|${JSON.stringify(e.target)}`;
const seq = (t: string) => flat(parseBookspace(t).nodes).map(key);
/** Tree without line numbers. */
const shape = (nodes: Node[]): unknown =>
  nodes.map((n) =>
    n.type === "entry"
      ? { t: n.title, g: n.target, c: shape(n.children) }
      : n.type === "part"
        ? { part: n.title }
        : { sep: true },
  );
const treeOf = (t: string) => shape(parseBookspace(t).nodes);
const structure = (t: string) =>
  parseBookspace(t).nodes.filter((n) => n.type !== "entry").map((n) => (n.type === "part" ? "#" + n.title : "---"));

/** Minimal diff: strip common prefix/suffix lines, return what is left on each side. */
function diff(a: string, b: string) {
  const x = split(a);
  const y = split(b);
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  return { start: p, old: x.slice(p, x.length - s), now: y.slice(p, y.length - s) };
}
const ok = (r: EditResult | null): EditResult => {
  expect(r).not.toBeNull();
  return r!;
};

// ------------------------------------------------------------------ tests

describe("moveUp / moveDown", () => {
  it("swaps with the previous sibling, subtree included", () => {
    const r = ok(moveUp(DOC, lineOf(DOC, "A2")));
    expect(split(r.text)[r.line]).toBe("- A2");
    expect(treeOf(r.text)).not.toEqual(treeOf(DOC));
    const a = parseBookspace(r.text).nodes.filter((n) => n.type === "entry") as Entry[];
    expect(a.map((e) => e.title)).toEqual(["Preface", "A2", "A1", "Three", "B1", "B2"]);
    expect(a[2].children.map((c) => c.title)).toEqual(["A1a", "A1b"]);
    // minimal diff: only the swapped blocks (A1 subtree = 4 lines, A2 = 1)
    const d = diff(DOC, r.text);
    expect(d.old).toHaveLength(5);
    expect(d.now).toEqual(["- A2", "- [[A1]]", "  - [[A1a]]", "  - A1b", "    - [A1b1](./a1b1.md)"]);
  });
  it("moveDown moves a subtree below the next sibling and reports the new line", () => {
    const r = ok(moveDown(DOC, lineOf(DOC, "[[A1]]")));
    expect(split(r.text)[r.line]).toBe("- [[A1]]");
    expect(split(r.text).slice(r.line, r.line + 4)).toEqual(split(DOC).slice(8, 12));
    expect(diff(DOC, r.text).now[0]).toBe("- A2");
  });
  it("is null at the ends and does not cross parts or separators", () => {
    expect(moveUp(DOC, lineOf(DOC, "Preface"))).toBeNull();
    expect(moveUp(DOC, lineOf(DOC, "[[A1]]"))).toBeNull(); // first of its part
    expect(moveDown(DOC, lineOf(DOC, "Three"))).toBeNull(); // last before separator
    expect(moveDown(DOC, lineOf(DOC, "B2"))).toBeNull();
    expect(moveUp(DOC, lineOf(DOC, "[[A1a]]"))).toBeNull();
    expect(moveUp(DOC, 6)).toBeNull(); // a part line is not an entry
  });
  it("keeps blank/comment lines between blocks in place", () => {
    const t = "- A\n  - A1\n<!-- note -->\n\n- B\n";
    const r = ok(moveUp(t, 4));
    expect(r.text).toBe("- B\n<!-- note -->\n\n- A\n  - A1\n");
  });
});

describe("indent / outdent", () => {
  it("indent makes the entry the last child of the previous sibling, re-indenting the subtree", () => {
    const r = ok(indent(DOC, lineOf(DOC, "A2")));
    const a1 = (parseBookspace(r.text).nodes.find((n) => n.type === "entry" && n.title === "A1") as Entry);
    expect(a1.children.map((c) => c.title)).toEqual(["A1a", "A1b", "A2"]);
    expect(split(r.text)[r.line]).toBe("  - A2");
    const d = diff(DOC, r.text);
    expect(d.old).toEqual(["- A2"]);
    expect(d.now).toEqual(["  - A2"]);
  });
  it("indent of a parent keeps relative structure", () => {
    const t = "- A\n- B\n    - B1\n        - B2\n";
    const r = ok(indent(t, 1));
    expect(r.text).toBe("- A\n    - B\n        - B1\n            - B2\n");
    expect(split(r.text)[r.line]).toBe("    - B");
  });
  it("indent under a sibling without children uses the file unit (default 2 spaces)", () => {
    expect(ok(indent("- A\n- B\n", 1)).text).toBe("- A\n  - B\n");
    expect(ok(indent("- A\n    - A1\n- B\n- C\n", 3)).text).toBe("- A\n    - A1\n- B\n    - C\n");
    expect(ok(indent("- A\n\t- A1\n- B\n- C\n", 3)).text).toBe("- A\n\t- A1\n- B\n\t- C\n");
  });
  it("indent is null without a previous sibling", () => {
    expect(indent(DOC, lineOf(DOC, "[[A1]]"))).toBeNull();
    expect(indent(DOC, lineOf(DOC, "A1a"))).toBeNull();
  });
  it("outdent follows the parent; later siblings become its children", () => {
    const t = "- P\n  - A\n  - E\n    - E1\n  - S\n- Q\n";
    const r = ok(outdent(t, 2));
    expect(r.text).toBe("- P\n  - A\n- E\n  - E1\n  - S\n- Q\n");
    expect(treeOf(r.text)).toEqual([
      { t: "P", g: null, c: [{ t: "A", g: null, c: [] }] },
      { t: "E", g: null, c: [{ t: "E1", g: null, c: [] }, { t: "S", g: null, c: [] }] },
      { t: "Q", g: null, c: [] },
    ]);
    expect(split(r.text)[r.line]).toBe("- E");
    const d = diff(t, r.text);
    expect(d.old).toEqual(["  - E", "    - E1"]);
    expect(d.now).toEqual(["- E", "  - E1"]);
  });
  it("outdent aligns a deeper later sibling so the entry's first child cannot capture it", () => {
    const t = "- P\n    - E\n      - E1\n    - S\n";
    const r = ok(outdent(t, 1));
    expect(treeOf(r.text)).toEqual([
      { t: "P", g: null, c: [] },
      { t: "E", g: null, c: [{ t: "E1", g: null, c: [] }, { t: "S", g: null, c: [] }] },
    ]);
  });
  it("outdent is null at top level", () => {
    expect(outdent(DOC, lineOf(DOC, "A2"))).toBeNull();
  });
  it("outdent of a nested-to-top entry in the DOC", () => {
    const r = ok(outdent(DOC, lineOf(DOC, "A1b")));
    expect(seq(r.text)).toEqual(seq(DOC));
    expect(split(r.text)[r.line]).toBe("- A1b");
    expect(diff(DOC, r.text).old).toEqual(["  - A1b", "    - [A1b1](./a1b1.md)"]);
  });
});

describe("addEntry", () => {
  it("adds a last child with a deeper indent or the existing child indent", () => {
    const r = ok(addEntry(DOC, "New", lineOf(DOC, "A2"), "child"));
    expect(split(r.text)[r.line]).toBe("  - New");
    expect(diff(DOC, r.text)).toMatchObject({ old: [], now: ["  - New"] });
    const r2 = ok(addEntry(DOC, "New", lineOf(DOC, "[[A1]]"), "child"));
    expect(diff(DOC, r2.text).now).toEqual(["  - New"]);
    expect(r2.line).toBe(lineOf(DOC, "A1b1") + 1);
  });
  it("adds a sibling after the subtree", () => {
    const r = ok(addEntry(DOC, "New", lineOf(DOC, "[[A1]]"), "sibling-after"));
    expect(diff(DOC, r.text)).toMatchObject({ old: [], now: ["- New"] });
    expect(r.line).toBe(lineOf(DOC, "A1b1") + 1);
    const r2 = ok(addEntry(DOC, "New", lineOf(DOC, "A1b"), "sibling-after"));
    expect(diff(DOC, r2.text).now).toEqual(["  - New"]);
  });
  it("adds after a part title, as first entry", () => {
    const r = ok(addEntry(DOC, "New", lineOf(DOC, "# Part A"), "child"));
    expect(diff(DOC, r.text).now).toEqual(["- New"]);
    expect(r.line).toBe(lineOf(DOC, "[[A1]]"));
    const r2 = ok(addEntry(DOC, "New", lineOf(DOC, "# Part B"), "sibling-after"));
    expect(diff(DOC, r2.text).now).toEqual(["", "- New"]); // tie in part spacing: blank line
    expect(r2.line).toBe(lineOf(DOC, "# Part B") + 2);
  });
  it("adds into an empty part with a blank line when the file separates parts from lists", () => {
    const t = "# A\n\n- x\n\n# Empty\n\n---\n";
    const r = ok(addEntry(t, "New", 4, "child"));
    expect(r.text).toBe("# A\n\n- x\n\n# Empty\n\n- New\n\n---\n");
    expect(treeOf(r.text)).toEqual([
      { part: "A" },
      { t: "x", g: null, c: [] },
      { part: "Empty" },
      { t: "New", g: null, c: [] },
      { sep: true },
    ]);
  });
  it("adds at the end of the file, keeping the trailing newline state", () => {
    expect(ok(addEntry(DOC, "New", null, "sibling-after")).text).toBe(DOC.replace(/\n$/, "") + "\n- New\n");
    const nt = DOC.replace(/\n+$/, "");
    const r = ok(addEntry(nt, "New", null, "sibling-after"));
    expect(r.text).toBe(nt + "\n- New");
    expect(r.text.endsWith("\n")).toBe(false);
  });
  it("rejects empty titles and bad targets", () => {
    expect(addEntry(DOC, "  ", 4, "child")).toBeNull();
    expect(addEntry(DOC, "x", lineOf(DOC, "---", 1), "child")).toBeNull();
    expect(addEntry(DOC, "x", 999, "child")).toBeNull();
  });
});

describe("makeStub / linkEntry", () => {
  it("turns wikilinks, aliases and md links into stubs using the display title", () => {
    expect(ok(makeStub("- [[Note]]\n", 0)).text).toBe("- Note\n");
    expect(ok(makeStub("* [[dir/Note|Shown]]\n", 0)).text).toBe("* Shown\n");
    expect(ok(makeStub("- [Title](./p.md)\n", 0)).text).toBe("- Title\n");
  });
  it("leaves children untouched and is null on stubs", () => {
    const r = ok(makeStub(DOC, lineOf(DOC, "[[A1]]")));
    expect(diff(DOC, r.text)).toMatchObject({ old: ["- [[A1]]"], now: ["- A1"] });
    expect(treeOf(r.text)).not.toEqual(treeOf(DOC));
    expect(makeStub(DOC, lineOf(DOC, "A2"))).toBeNull();
  });
  it("linkEntry replaces content, keeping indent and bullet", () => {
    const t = "- A\n  * B\n";
    expect(ok(linkEntry(t, 1, "[[Note]]")).text).toBe("- A\n  * [[Note]]\n");
    const r = ok(linkEntry(DOC, lineOf(DOC, "A1b"), "[Title](./p.md)"));
    expect(diff(DOC, r.text)).toMatchObject({ old: ["  - A1b"], now: ["  - [Title](./p.md)"] });
    const e = flat(parseBookspace(r.text).nodes).find((x) => x.title === "Title")!;
    expect(e.children.map((c) => c.title)).toEqual(["A1b1"]);
    expect(linkEntry(DOC, 0, "[[x]]")).toBeNull(); // frontmatter is not content
  });
});

describe("removeEntry", () => {
  it("deletes the line and promotes children one level", () => {
    const r = ok(removeEntry(DOC, lineOf(DOC, "A1b")));
    expect(diff(DOC, r.text)).toMatchObject({
      old: ["  - A1b", "    - [A1b1](./a1b1.md)"],
      now: ["  - [A1b1](./a1b1.md)"],
    });
    expect(seq(r.text)).toEqual(seq(DOC).filter((k) => !k.startsWith("A1b|")));
  });
  it("promotes top-level children to top level and keeps deep structure", () => {
    const t = "- A\n    - B\n        - C\n    - D\n- E\n";
    expect(ok(removeEntry(t, 0)).text).toBe("- B\n    - C\n- D\n- E\n");
  });
  it("removing a leaf only removes its line", () => {
    const r = ok(removeEntry(DOC, lineOf(DOC, "B2")));
    expect(diff(DOC, r.text)).toMatchObject({ old: ["- B2"], now: [] });
  });
});

describe("insertSeparator / insertPart", () => {
  it("pads with blank lines", () => {
    const r = ok(insertSeparator(DOC, lineOf(DOC, "A2")));
    expect(diff(DOC, r.text).now).toEqual(["", "---", ""]);
    expect(split(r.text)[r.line]).toBe("---");
    expect(structure(r.text)).toEqual(["#Part A", "---", "---", "#Part B"]);
  });
  it("does not double blank lines", () => {
    const r = ok(insertPart(DOC, "Mid", lineOf(DOC, "# Part B")));
    expect(diff(DOC, r.text).now).toEqual(["# Mid", ""]);
    expect(structure(r.text)).toEqual(["#Part A", "---", "#Mid", "#Part B"]);
  });
  it("part before a list follows the file's part spacing", () => {
    const tight = "# A\n- x\n\n- y\n";
    expect(ok(insertPart(tight, "N", 3)).text).toBe("# A\n- x\n\n# N\n- y\n");
    const spaced = "# A\n\n- x\n\n- y\n";
    expect(ok(insertPart(spaced, "N", 4)).text).toBe("# A\n\n- x\n\n# N\n\n- y\n");
  });
  it("appends at end of file and refuses frontmatter", () => {
    expect(ok(insertSeparator("- a\n", 99)).text).toBe("- a\n\n---\n");
    expect(ok(insertPart("- a", "T", 1)).text).toBe("- a\n\n## T");
    expect(insertSeparator(DOC, 1)).toBeNull();
    expect(insertPart(DOC, " ", 5)).toBeNull();
  });
});

describe("placeEntry", () => {
  it("places under an entry, a part, and the end of the file", () => {
    const a = ok(placeEntry(DOC, "[[New]]", "New", lineOf(DOC, "[[A1]]")));
    expect(diff(DOC, a.text)).toMatchObject({ old: [], now: ["  - [[New]]"] });
    const b = ok(placeEntry(DOC, "[[New]]", "New", lineOf(DOC, "# Part B")));
    expect(diff(DOC, b.text).now).toEqual(["- [[New]]"]);
    expect(b.line).toBe(lineOf(DOC, "B2") + 1);
    const c = ok(placeEntry(DOC, "[[New]]", "New", null));
    expect(c.text).toBe(DOC + "- [[New]]\n");
    const f = ok(placeEntry(DOC, "[[New]]", "New", lineOf(DOC, "# Part A"), "first"));
    expect(f.line).toBe(lineOf(DOC, "[[A1]]"));
  });
  it("falls back to a stub title when linkText is empty", () => {
    expect(ok(placeEntry("- a\n", "", "T", null)).text).toBe("- a\n- T\n");
  });
});

describe("line endings and trailing newline", () => {
  const crlf = DOC.replace(/\n/g, "\r\n");
  it("preserves CRLF", () => {
    const ops: (EditResult | null)[] = [
      moveUp(crlf, lineOf(DOC, "A2")),
      moveDown(crlf, lineOf(DOC, "[[A1]]")),
      indent(crlf, lineOf(DOC, "A2")),
      outdent(crlf, lineOf(DOC, "A1b")),
      addEntry(crlf, "N", lineOf(DOC, "A2"), "child"),
      makeStub(crlf, lineOf(DOC, "[[A1]]")),
      linkEntry(crlf, lineOf(DOC, "A2"), "[[X]]"),
      removeEntry(crlf, lineOf(DOC, "A1b")),
      insertSeparator(crlf, lineOf(DOC, "A2")),
      insertPart(crlf, "P", lineOf(DOC, "A2")),
      placeEntry(crlf, "[[X]]", "X", null),
    ];
    for (const r of ops) {
      expect(r).not.toBeNull();
      expect(r!.text.replace(/\r\n/g, "")).not.toContain("\n");
      expect(r!.text.replace(/\r\n/g, "")).not.toContain("\r");
    }
    // and the CRLF edit equals the LF edit converted
    expect(ops[0]!.text).toBe(moveUp(DOC, lineOf(DOC, "A2"))!.text.replace(/\n/g, "\r\n"));
  });
  it("preserves a missing trailing newline", () => {
    const nt = DOC.replace(/\n+$/, "");
    for (const r of [
      moveUp(nt, lineOf(DOC, "B2")),
      moveDown(nt, lineOf(DOC, "B1")),
      removeEntry(nt, lineOf(DOC, "B2")),
      indent(nt, lineOf(DOC, "B2")),
      makeStub(nt, lineOf(DOC, "[[A1]]")),
      addEntry(nt, "N", lineOf(DOC, "B2"), "sibling-after"),
    ]) {
      expect(ok(r).text.endsWith("\n")).toBe(false);
    }
    expect(ok(moveUp(nt, lineOf(DOC, "B2"))).text.endsWith("- B1")).toBe(true);
    expect(ok(addEntry(nt, "N", lineOf(DOC, "B2"), "sibling-after")).text).toBe(nt + "\n- N");
  });
  it("keeps a trailing newline", () => {
    expect(ok(moveUp(DOC, lineOf(DOC, "B2"))).text.endsWith("\n")).toBe(true);
  });
});

describe("first / last entries and odd shapes", () => {
  it("first entry cannot move up or indent; last cannot move down", () => {
    const t = "- A\n- B\n";
    expect(moveUp(t, 0)).toBeNull();
    expect(indent(t, 0)).toBeNull();
    expect(moveDown(t, 1)).toBeNull();
    expect(ok(moveDown(t, 0)).text).toBe("- B\n- A\n");
    expect(ok(moveUp(t, 1)).text).toBe("- B\n- A\n");
  });
  it("keeps mixed bullets, comments, unknown lines and tabs", () => {
    const t = "- A\n\t* A1\n\tstray text\n<!-- c -->\n+ B\n";
    const r = ok(moveUp(t, 4));
    expect(split(r.text)).toContain("<!-- c -->");
    expect(split(r.text)).toContain("\tstray text");
    expect(ok(addEntry(t, "N", 0, "child")).text).toContain("\t* N");
  });
  it("ignores frontmatter lines when a fence of --- appears later as a separator", () => {
    const r = ok(moveDown(DOC, lineOf(DOC, "B1")));
    expect(split(r.text).slice(0, 3)).toEqual(split(DOC).slice(0, 3));
  });
});

// ----------------------------------------------------------- property style

describe.each(["cybersecurity.BOOKSPACE.md", "number-theory.BOOKSPACE.md"])("properties: %s", (name) => {
  const text = fixture(name);
  const entries = flat(parseBookspace(text).nodes);
  const base = seq(text);
  const nonItem = (t: string) =>
    split(t)
      .filter((l) => !/^[ \t]*[-*+][ \t]+/.test(l))
      .join("\n");
  const sortedSeq = (t: string) => seq(t).slice().sort();
  const noBlank = (t: string) => split(t).filter((l) => l.trim() !== "");

  it("move ops: same multiset, same parts/separators, same lines count, inverse is byte-identical", () => {
    let moved = 0;
    for (const e of entries) {
      for (const [op, inv] of [
        [moveUp, moveDown],
        [moveDown, moveUp],
      ] as const) {
        const r = op(text, e.line);
        if (!r) continue;
        moved++;
        expect(sortedSeq(r.text)).toEqual(sortedSeq(text));
        expect(structure(r.text)).toEqual(structure(text));
        expect(split(r.text)).toHaveLength(split(text).length);
        expect(nonItem(r.text)).toBe(nonItem(text));
        expect(key(flat(parseBookspace(r.text).nodes).find((x) => x.line === r.line)!)).toBe(key(e));
        const back = inv(r.text, r.line);
        expect(back?.text).toBe(text);
      }
    }
    expect(moved).toBeGreaterThan(50);
  });

  it("indent / outdent keep document order of entries and everything else", () => {
    let n = 0;
    for (const e of entries) {
      for (const op of [indent, outdent]) {
        const r = op(text, e.line);
        if (!r) continue;
        n++;
        expect(seq(r.text)).toEqual(base);
        expect(structure(r.text)).toEqual(structure(text));
        expect(nonItem(r.text)).toBe(nonItem(text));
        expect(split(r.text)).toHaveLength(split(text).length);
      }
    }
    expect(n).toBeGreaterThan(50);
  });

  it("indent changes the depth by one; outdent reduces it by one", () => {
    const depthOf = (t: string, line: number) => {
      let d = -1;
      walkEntries(parseBookspace(t).nodes, (x, dep) => {
        if (x.line === line) d = dep;
      });
      return d;
    };
    const d0 = new Map<number, number>();
    walkEntries(parseBookspace(text).nodes, (x, dep) => d0.set(x.line, dep));
    for (const e of entries) {
      const a = indent(text, e.line);
      if (a) expect(depthOf(a.text, a.line)).toBe(d0.get(e.line)! + 1);
      const b = outdent(text, e.line);
      if (b) expect(depthOf(b.text, b.line)).toBe(d0.get(e.line)! - 1);
    }
  });

  it("makeStub / linkEntry change exactly one line and one entry", () => {
    for (const e of entries) {
      const s = makeStub(text, e.line);
      expect(s === null).toBe(e.target === null);
      if (s) {
        const d = diff(text, s.text);
        expect(d.old).toHaveLength(1);
        expect(d.now).toHaveLength(1);
        const after = seq(s.text);
        expect(after.filter((k, i) => k !== base[i])).toHaveLength(1);
        expect(shape(parseBookspace(s.text).nodes)).not.toBeNull();
      }
      const l = linkEntry(text, e.line, "[[Zed]]");
      const d = diff(text, l!.text);
      expect(d.old).toHaveLength(1);
      expect(d.now).toHaveLength(1);
      expect(structure(l!.text)).toEqual(structure(text));
      expect(seq(l!.text).filter((k, i) => k !== base[i])).toEqual(["Zed|" + JSON.stringify({ kind: "wikilink", link: "Zed" })]);
    }
  });

  it("removeEntry removes exactly one entry (or one line), keeping order and structure", () => {
    for (let i = 0; i < entries.length; i++) {
      const r = removeEntry(text, entries[i].line)!;
      const expected = base.slice();
      expected.splice(i, 1);
      expect(seq(r.text)).toEqual(expected);
      expect(structure(r.text)).toEqual(structure(text));
      expect(split(r.text)).toHaveLength(split(text).length - 1);
      expect(nonItem(r.text)).toBe(nonItem(text));
    }
  });

  it("addEntry adds exactly one stub at the right place", () => {
    for (const e of entries) {
      for (const where of ["child", "sibling-after"] as const) {
        const r = addEntry(text, "Brand New", e.line, where)!;
        const after = flat(parseBookspace(r.text).nodes);
        expect(after).toHaveLength(entries.length + 1);
        expect(after.find((x) => x.line === r.line)!.title).toBe("Brand New");
        expect(seq(r.text).filter((k) => k !== "Brand New|null")).toEqual(base);
        expect(structure(r.text)).toEqual(structure(text));
        expect(noBlank(r.text)).toHaveLength(noBlank(text).length + 1);
      }
    }
    // parts and the end of the file
    for (const n of parseBookspace(text).nodes.filter((x) => x.type === "part")) {
      const r = addEntry(text, "Brand New", n.line, "child")!;
      expect(seq(r.text).filter((k) => k !== "Brand New|null")).toEqual(base);
      expect(structure(r.text)).toEqual(structure(text));
      expect(seq(r.text)).toHaveLength(base.length + 1);
    }
    const end = addEntry(text, "Brand New", null, "sibling-after")!;
    expect(seq(end.text)).toEqual([...base, "Brand New|null"]);
    expect(end.text.endsWith("\n")).toBe(text.endsWith("\n"));
  });

  it("placeEntry under parts, entries and the end of the file", () => {
    for (const n of parseBookspace(text).nodes) {
      if (n.type === "separator") continue;
      const r = placeEntry(text, "[[Page]]", "Page", n.line)!;
      expect(seq(r.text)).toHaveLength(base.length + 1);
      expect(structure(r.text)).toEqual(structure(text));
      expect(seq(r.text).filter((k) => !k.startsWith("Page|"))).toEqual(base);
    }
  });

  it("insertSeparator / insertPart add exactly one structural node and no entries", () => {
    const body = split(text);
    const boundaries = new Set(parseForReview(text).nodes.map((n) => n.line));
    for (let i = 0; i < body.length; i++) {
      const s = insertSeparator(text, i);
      if (!s) {
        // refused: inside the frontmatter, or not a top-level boundary (e.g. a child entry)
        expect(i < 5 || !boundaries.has(i)).toBe(true);
        expect(insertPart(text, "Newpart", i)).toBeNull();
        continue;
      }
      expect(boundaries.has(i) || i >= body.length - 1).toBe(true); // a boundary, or end of file
      expect(seq(s.text)).toEqual(base);
      expect(split(s.text)[s.line]).toBe("---");
      expect(structure(s.text)).toHaveLength(structure(text).length + 1);
      const p = insertPart(text, "Newpart", i)!;
      expect(seq(p.text)).toEqual(base);
      expect(structure(p.text)).toContain("#Newpart");
      expect(structure(p.text).filter((x) => x !== "#Newpart")).toEqual(structure(text));
    }
  });

  it("is byte-identical outside the changed region for CRLF-converted input", () => {
    const c = text.replace(/\n/g, "\r\n");
    for (const e of entries.slice(0, 40)) {
      const a = moveUp(text, e.line);
      const b = moveUp(c, e.line);
      expect(b?.text).toBe(a?.text.replace(/\n/g, "\r\n"));
    }
  });
});

import * as E from "../../src/edits/edits";
import { parseBookspace as parseForReview } from "../../src/core/parser";

describe("insertSeparator / insertPart boundaries (reviewer findings)", () => {
  it("refuses a separator at line 0 of a file without frontmatter (it would become frontmatter)", () => {
    expect(E.insertSeparator("- a\n---\n- b\n", 0)).toBeNull();
    // the same spot is fine when real frontmatter exists
    const fm = "---\nbookspaceVersion: 1\n---\n- a\n";
    const r = E.insertSeparator(fm, 3)!;
    expect(parseForReview(r.text).nodes.map((n) => n.type)).toEqual(["separator", "entry"]);
  });

  it("refuses lines inside code fences, comments, and between a parent and its child", () => {
    expect(E.insertSeparator("# P\n```\nx\ny\n```\n", 3)).toBeNull();
    expect(E.insertPart("<!--\n- a\n--!>\n- b\n".replace("--!>", "-->"), "P", 1)).toBeNull();
    expect(E.insertPart("- a\n  - b\n", "P", 1)).toBeNull();
  });

  it("still allows real boundaries and end of file", () => {
    const t = "- a\n- b\n# P\n- c\n";
    const mid = E.insertSeparator(t, 1)!;
    expect(parseForReview(mid.text).nodes.map((n) => n.type)).toEqual(["entry", "separator", "entry", "part", "entry"]);
    const end = E.insertPart(t, "Last", 99)!;
    expect((() => { const n = parseForReview(end.text).nodes; return n[n.length - 1]; })()).toMatchObject({ type: "part", title: "Last" });
  });
});

describe("removeStructural", () => {
  it("removes a separator or a part heading and nothing else", () => {
    const t = "- a\n\n---\n\n# P\n- b\n";
    const sep = E.removeStructural(t, 2)!;
    expect(parseForReview(sep.text).nodes.map((n) => n.type)).toEqual(["entry", "part", "entry"]);
    expect(sep.text).toBe("- a\n\n# P\n- b\n"); // no double blank line left behind
    const part = E.removeStructural(t, 4)!;
    expect(parseForReview(part.text).nodes.map((n) => n.type)).toEqual(["entry", "separator", "entry"]);
  });
  it("refuses entries and non-structural lines", () => {
    expect(E.removeStructural("- a\n# P\n", 0)).toBeNull();
    expect(E.removeStructural("- a\n# P\n", 5)).toBeNull();
  });
});

describe("removeStructural frontmatter guard (reviewer finding)", () => {
  it("refuses a removal that would leave `---` as the first line", () => {
    expect(E.removeStructural("# Part\n---\n- a\n- b\n---\n- c\n", 0)).toBeNull();
    // fine when real frontmatter exists
    const fm = "---\nbookspaceVersion: 1\n---\n# Part\n---\n- a\n";
    const r = E.removeStructural(fm, 3)!;
    expect(parseForReview(r.text).nodes.map((n) => n.type)).toEqual(["separator", "entry"]);
  });
});
