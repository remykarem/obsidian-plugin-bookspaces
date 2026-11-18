import { describe, expect, it } from "vitest";
import { buildRows, referencedPaths, type Resolver, type ViewState } from "../../src/core/model";
import { parseBookspace, type Target } from "../../src/core/parser";

// A fake vault: these targets exist. "empty.md" exists but has no content.
const files: Record<string, { empty: boolean }> = {
  "a.md": { empty: false },
  "b.md": { empty: false },
  "empty.md": { empty: true },
  "deep/c.md": { empty: false },
};
const resolver: Resolver = {
  resolve(t: Target) {
    const key = t.kind === "wikilink" ? `${t.link}.md` : t.kind === "md" ? t.path.replace(/^\.\//, "") : null;
    return key && files[key] ? { path: key, empty: files[key].empty } : null;
  },
};
const state = (over: Partial<ViewState> = {}): ViewState => ({
  mode: "expanded",
  toggled: new Set(),
  filter: "",
  activePath: null,
  ...over,
});
const titles = (rows: ReturnType<typeof buildRows>) =>
  rows.map((r) => (r.kind === "separator" ? "---" : r.kind === "part" ? `# ${r.title}` : `${"  ".repeat(r.depth)}${r.title}`));

const SRC = `
- [[a]]
---
# Part One
- [[b]]
  - Draft child
    - [[deep/c]]
- [Gone](./gone.md)
- [[empty]]
# Part Two
- Later
`;

describe("buildRows", () => {
  it("flattens in order, with parts, separators and nesting", () => {
    const rows = buildRows(parseBookspace(SRC), resolver, state());
    expect(titles(rows)).toEqual([
      "a", "---", "# Part One", "b", "  Draft child", "    c", "Gone", "empty", "# Part Two", "Later",
    ]);
  });

  it("marks stub kinds according to bookspaceStubs", () => {
    const rows = buildRows(parseBookspace(SRC), resolver, state()).filter((r) => r.kind === "entry") as any[];
    const by = Object.fromEntries(rows.map((r) => [r.title, r.stub]));
    expect(by).toMatchObject({ a: null, b: null, "Draft child": "draft", Gone: "missing", empty: null, Later: "draft" });
    const withEmpty = buildRows(parseBookspace("---\nbookspaceStubs: [draft, missing, empty]\n---\n" + SRC), resolver, state());
    expect((withEmpty.find((r) => r.kind === "entry" && r.title === "empty") as any).stub).toBe("empty");
    const draftOnly = buildRows(parseBookspace("---\nbookspaceStubs: [draft]\n---\n" + SRC), resolver, state());
    expect((draftOnly.find((r) => r.kind === "entry" && r.title === "Gone") as any).stub).toBeNull();
  });

  it("highlights the active page, including duplicates", () => {
    const rows = buildRows(parseBookspace("- [[a]]\n- [[b]]\n- [[a]]\n"), resolver, state({ activePath: "a.md" })) as any[];
    expect(rows.map((r) => r.active)).toEqual([true, false, true]);
  });

  it("collapse: toggling flips the default; a stub parent can still have children", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n" + SRC);
    const key = (buildRows(book, resolver, state()).find((r) => r.kind === "entry" && r.title === "b") as any).key;
    const collapsed = buildRows(book, resolver, state({ toggled: new Set([key]) }));
    expect(titles(collapsed)).not.toContain("  Draft child");
    const partKey = (collapsed.find((r) => r.kind === "part") as any).key;
    const partClosed = buildRows(book, resolver, state({ toggled: new Set([partKey]) }));
    expect(titles(partClosed)).toEqual(["a", "---", "# Part One", "# Part Two", "Later"]);
  });

  it("mode collapsed starts everything closed; a flip then opens one node", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n" + SRC);
    const closed = buildRows(book, resolver, state({ mode: "collapsed" }));
    expect(titles(closed)).toEqual(["a", "---", "# Part One", "# Part Two"]);
    const partKey = (closed.find((r) => r.kind === "part") as any).key;
    const open = buildRows(book, resolver, state({ mode: "collapsed", toggled: new Set([partKey]) }));
    expect(titles(open)).toEqual(["a", "---", "# Part One", "b", "Gone", "empty", "# Part Two"]);
  });

  it("an old bookspaceExpand line is ignored without a warning", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\nbookspaceExpand: 1\n---\n" + SRC);
    expect(book.warnings).toEqual([]);
    expect(titles(buildRows(book, resolver, state()))).toContain("  Draft child");
  });

  it("numbers parts as chapters, with their entries under them (bookspaceNumbered)", () => {
    const rows = buildRows(parseBookspace("---\nbookspaceNumbered: true\n---\n- [[a]]\n# P\n- [[b]]\n  - Kid\n- [[b]]\n# Q\n- Later\n"), resolver, state()) as any[];
    expect(rows.filter((r) => r.kind !== "separator").map((r) => `${r.number} ${r.title}`)).toEqual([
      "1 a", "2 P", "2.1 b", "2.1.1 Kid", "2.2 b", "3 Q", "3.1 Later",
    ]);
  });

  it("numbering is off by default: no numbers on parts or entries", () => {
    const rows = buildRows(parseBookspace("# P\n- [[a]]\n"), resolver, state()) as any[];
    expect(rows.every((r) => r.kind === "separator" || r.number === null)).toBe(true);
  });

  it("cybersecurity: Preface is 1, Principles is 2, Principle of Least Privilege is 2.1", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync(new URL("../fixtures/cybersecurity.BOOKSPACE.md", import.meta.url), "utf8");
    const rows = buildRows(parseBookspace("---\nbookspaceNumbered: true\n---\n" + text.replace(/^---[\s\S]*?---\n/, "")), resolver, state()) as any[];
    const num = (title: string) => rows.find((r) => r.title === title)?.number;
    expect(num("Preface")).toBe("1");
    expect(num("Principles")).toBe("2");
    expect(num("Principle of Least Privilege")).toBe("2.1");
    expect(num("Reduce blast radius")).toBe("2.3");
    expect(num("Non-goals")).toBe("3");
  });

  it("filter keeps ancestors of matches, drops separators and empty parts", () => {
    const rows = buildRows(parseBookspace(SRC), resolver, state({ filter: "draft" }));
    expect(titles(rows)).toEqual(["# Part One", "b", "  Draft child"]);
  });

  it("filter expands collapsed branches to reach a match", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n" + SRC);
    expect(titles(buildRows(book, resolver, state({ mode: "collapsed", filter: "c" })))).toContain("    c");
  });

  it("duplicate titles get distinct keys", () => {
    const rows = buildRows(parseBookspace("- [[a]]\n- [[a]]\n"), resolver, state());
    const keys = rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(2);
  });

  it("referencedPaths lists linked files only", () => {
    const set = referencedPaths(parseBookspace(SRC), resolver);
    expect([...set].sort()).toEqual(["a.md", "b.md", "deep/c.md", "empty.md"]);
  });
});

describe("reveal", () => {
  const book = () => parseBookspace("---\nbookspaceCollapsible: true\n---\n" + SRC);
  const mode = "collapsed" as const;
  it("opens collapsed ancestors of the active page, then leaves them user-controlled", () => {
    const toggled = new Set<string>();
    const rows = buildRows(book(), resolver, { mode, toggled, filter: "", activePath: "deep/c.md", reveal: true });
    expect(titles(rows)).toContain("    c"); // depth-2 page visible although the mode is collapsed
    expect((rows.find((r) => r.kind === "entry" && r.title === "c") as any).active).toBe(true);
    // a later render without reveal keeps it open...
    const again = buildRows(book(), resolver, { mode, toggled, filter: "", activePath: "deep/c.md" });
    expect(titles(again)).toContain("    c");
    // ...and the user can collapse the ancestor again
    const bKey = (again.find((r) => r.kind === "entry" && r.title === "b") as any).key;
    toggled.has(bKey) ? toggled.delete(bKey) : toggled.add(bKey);
    expect(titles(buildRows(book(), resolver, { mode, toggled, filter: "", activePath: "deep/c.md" }))).not.toContain("  Draft child");
  });

  it("also opens the part that contains the active page", () => {
    const b = parseBookspace("---\nbookspaceCollapsible: true\n---\n" + SRC);
    const partKey = (buildRows(b, resolver, state()).find((r) => r.kind === "part") as any).key;
    const rows = buildRows(b, resolver, { mode: "expanded", toggled: new Set([partKey]), filter: "", activePath: "b.md", reveal: true });
    expect(titles(rows)).toContain("b");
  });
});

describe("bookspaceCollapsible: false (static list)", () => {
  it("ignores the mode and saved toggles: everything is always shown", () => {
    const b = parseBookspace("---\nbookspaceCollapsible: false\n---\n" + SRC);
    const partKey = (buildRows(b, resolver, state()).find((r) => r.kind === "part") as any).key;
    const rows = buildRows(b, resolver, state({ mode: "collapsed", toggled: new Set([partKey, "/b"]) }));
    expect(titles(rows)).toEqual([
      "a", "---", "# Part One", "b", "  Draft child", "    c", "Gone", "empty", "# Part Two", "Later",
    ]);
    expect(rows.every((r) => r.kind === "separator" || !(r as any).collapsed)).toBe(true);
  });
});

describe("a part's scope ends at the first separator or the next part", () => {
  const src = "---\nbookspaceCollapsible: true\n---\n# A\n- [[a]]\n---\n# B\n- [[b]]\n- Later\n---\n- [[a]]\n---\n# C\n- [[b]]\n";
  const partKey = (rows: ReturnType<typeof buildRows>, title: string) =>
    (rows.find((r) => r.kind === "part" && r.title === title) as any).key;

  it("collapsing a part hides only its own entries; separators and later entries stay", () => {
    const book = parseBookspace(src);
    const open = buildRows(book, resolver, state());
    expect(titles(open)).toEqual(["# A", "a", "---", "# B", "b", "Later", "---", "a", "---", "# C", "b"]);
    expect(titles(buildRows(book, resolver, state({ toggled: new Set([partKey(open, "A")]) })))).toEqual([
      "# A", "---", "# B", "b", "Later", "---", "a", "---", "# C", "b",
    ]);
    // B owns b and Later only: the entry after the second `---` is not hidden
    expect(titles(buildRows(book, resolver, state({ toggled: new Set([partKey(open, "B")]) })))).toEqual([
      "# A", "a", "---", "# B", "---", "a", "---", "# C", "b",
    ]);
  });

  it("collapsing every part leaves separators and post-separator entries", () => {
    const book = parseBookspace(src);
    const open = buildRows(book, resolver, state());
    const all = new Set(["A", "B", "C"].map((t) => partKey(open, t)));
    expect(titles(buildRows(book, resolver, state({ toggled: all })))).toEqual(["# A", "---", "# B", "---", "a", "---", "# C"]);
  });

  it("a part with no separator still owns everything up to the next part", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n# A\n- [[a]]\n- [[b]]\n# B\n- Later\n");
    const open = buildRows(book, resolver, state());
    expect(titles(buildRows(book, resolver, state({ toggled: new Set([partKey(open, "A")]) })))).toEqual(["# A", "# B", "Later"]);
  });

  it("two parts back to back: collapsing the first hides nothing of the second", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n# A\n# B\n- [[b]]\n");
    const open = buildRows(book, resolver, state());
    expect(titles(buildRows(book, resolver, state({ toggled: new Set([partKey(open, "A")]) })))).toEqual(["# A", "# B", "b"]);
  });

  it("separator then no part: later entries render at depth 0 and survive a collapsed part", () => {
    const book = parseBookspace("---\nbookspaceCollapsible: true\n---\n# A\n- [[a]]\n---\n- [[b]]\n  - Kid\n");
    const open = buildRows(book, resolver, state());
    const rows = buildRows(book, resolver, state({ mode: "collapsed" }));
    expect(titles(rows)).toEqual(["# A", "---", "b"]);
    expect(titles(open)).toEqual(["# A", "a", "---", "b", "  Kid"]);
    expect(open.filter((r) => r.kind === "entry" && r.title === "b").map((r: any) => r.depth)).toEqual([0]);
  });

  it("separators stay hidden while filtering, as before", () => {
    expect(titles(buildRows(parseBookspace(src), resolver, state({ filter: "later" })))).toEqual(["# B", "Later"]);
  });

  it("reveal opens the part only for an active page inside its scope", () => {
    const book = parseBookspace(src);
    const rows = buildRows(book, resolver, state({ mode: "collapsed", reveal: true, activePath: "b.md" }));
    // b.md is in B's scope and also after C: both open; the entry after the 2nd `---` (a.md) is top-level
    expect(titles(rows)).toContain("Later");
    const rows2 = buildRows(book, resolver, state({ mode: "collapsed", reveal: true, activePath: "a.md" }));
    expect(titles(rows2)).toContain("a");
    expect(titles(rows2)).not.toContain("Later");
  });
});

describe("numbering with a running counter (bookspaceNumbered)", () => {
  const num = (text: string) =>
    (buildRows(parseBookspace("---\nbookspaceNumbered: true\n---\n" + text), resolver, state()) as any[])
      .filter((r) => r.kind !== "separator")
      .map((r) => `${r.number} ${r.title}`);

  it("preamble, parts and post-separator entries share one counter", () => {
    expect(num("- [[a]]\n- [[b]]\n# P\n- p1\n  - p1k\n- p2\n---\n- x\n- y\n# Q\n- q1\n---\n- z\n")).toEqual([
      "1 a", "2 b", "3 P", "3.1 p1", "3.1.1 p1k", "3.2 p2", "4 x", "5 y", "6 Q", "6.1 q1", "7 z",
    ]);
  });

  it("a separator before the first part changes nothing, and entries after a separator in a part-less book count on", () => {
    expect(num("- a1\n---\n- a2\n")).toEqual(["1 a1", "2 a2"]);
  });

  it("a part directly after a separator takes the next number and starts its own entries", () => {
    expect(num("# P\n- p1\n---\n# Q\n- q1\n")).toEqual(["1 P", "1.1 p1", "2 Q", "2.1 q1"]);
  });
});

describe("display titles (live page titles for bare wikilinks)", () => {
  let live: Record<string, string> = { a: "Alpha Page" };
  const display = (e: any) => (e.target?.kind === "wikilink" ? live[e.target.link] ?? null : (live[e.title] ?? null));
  const src = "- [[a]]\n- [[b|Beta alias]]\n- [Gamma](./deep/c.md)\n- [[deep/c]]\n";
  const entries = (filter = "") => buildRows(parseBookspace(src), resolver, state({ filter }), display).filter((r) => r.kind === "entry") as any[];

  it("bare shows the page title; alias and markdown keep their text", () => {
    live = { a: "Alpha Page", b: "IGNORED", "deep/c": "Ignored too" };
    const rows = entries();
    expect(rows.map((r) => r.label)).toEqual(["Alpha Page", "Beta alias", "Gamma", "Ignored too"]);
    expect(rows.map((r) => r.title)).toEqual(["a", "Beta alias", "Gamma", "c"]);
  });
  it("falls back to the basename when the page is not resolved or has no title yet", () => {
    live = {};
    expect(entries().map((r) => r.label)).toEqual(["a", "Beta alias", "Gamma", "c"]);
    expect(buildRows(parseBookspace(src), resolver, state()).map((r: any) => r.label).filter(Boolean)).toEqual(["a", "Beta alias", "Gamma", "c"]);
  });
  it("keys do not change when the title does, so toggle state survives", () => {
    live = { a: "One" };
    const k1 = entries().map((r) => r.key);
    live = { a: "Two" };
    expect(entries().map((r) => r.key)).toEqual(k1);
  });
  it("the filter matches the displayed title, not the file name", () => {
    live = { a: "Alpha Page" };
    expect(entries("alpha page").map((r) => r.title)).toEqual(["a"]);
    expect(entries("beta").map((r) => r.title)).toEqual(["Beta alias"]);
  });
});
