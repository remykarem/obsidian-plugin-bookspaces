import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBookspace, walkEntries, type Entry } from "../../src/core/parser";

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

function all(book: ReturnType<typeof parseBookspace>): Entry[] {
  const out: Entry[] = [];
  walkEntries(book.nodes, (e) => out.push(e));
  return out;
}

describe("real books", () => {
  it("cybersecurity: 99 entries, 51 stubs, 16 parts, 10 separators, no warnings", () => {
    const b = parseBookspace(fixture("cybersecurity.BOOKSPACE.md"));
    const entries = all(b);
    expect(entries).toHaveLength(99);
    expect(entries.filter((e) => e.target === null)).toHaveLength(51);
    expect(b.nodes.filter((n) => n.type === "part")).toHaveLength(16);
    expect(b.nodes.filter((n) => n.type === "separator")).toHaveLength(10);
    expect(b.warnings).toEqual([]);
    expect(b.options.title).toBe("Cybersecurity Book");
    expect(b.options.version).toBe(1);
  });

  it("cybersecurity: nested entries under a stub parent (Exploits) and mixed indents", () => {
    const b = parseBookspace(fixture("cybersecurity.BOOKSPACE.md"));
    const exploits = all(b).find((e) => e.title === "Exploits")!;
    expect(exploits.target).toBeNull();
    expect(exploits.children.length).toBe(20);
    expect(exploits.children[0].title).toBe("Credential bypass");
    const ckpt = all(b).find((e) => e.title === "Key exchange + hybrid encryption")!;
    expect(ckpt.children.map((c) => c.title)).toEqual(["SSL/TLS", "SSH", "PGP", "S/MIME"]);
  });

  it("cybersecurity: empty part and duplicate entries survive", () => {
    const b = parseBookspace(fixture("cybersecurity.BOOKSPACE.md"));
    const idx = b.nodes.findIndex((n) => n.type === "part" && n.title === "Access control");
    expect(idx).toBeGreaterThan(0);
    expect(b.nodes[idx + 1].type).toBe("separator"); // no items under it
    expect(all(b).filter((e) => e.title === "Obscurity")).toHaveLength(2);
  });

  it("number-theory: 57 entries, 18 stubs, depth 4", () => {
    const b = parseBookspace(fixture("number-theory.BOOKSPACE.md"));
    const entries = all(b);
    expect(entries).toHaveLength(57);
    expect(entries.filter((e) => e.target === null)).toHaveLength(18);
    let max = 0;
    walkEntries(b.nodes, (_, d) => (max = Math.max(max, d)));
    expect(max + 1).toBe(4);
    const group = entries.find((e) => e.title === "Group-like")!;
    expect(group.target).toBeNull();
    expect(group.children.map((c) => c.title)).toEqual(["Group", "Abelian group", "Monoid"]);
    expect(b.warnings).toEqual([]);
  });
});

describe("format", () => {
  it("plain text is a stub; wikilinks and markdown links are pages", () => {
    const b = parseBookspace("- Stub\n- [[Note]]\n- [[folder/Other|Shown]]\n- [Md](./a/b.md)\n- [Ext](https://x.org/y)\n");
    const [stub, wiki, wiki2, md, ext] = all(b);
    expect(stub.target).toBeNull();
    expect(wiki.target).toEqual({ kind: "wikilink", link: "Note" });
    expect(wiki2.title).toBe("Shown");
    expect(wiki2.target).toEqual({ kind: "wikilink", link: "folder/Other" });
    expect(md.target).toEqual({ kind: "md", path: "./a/b.md" });
    expect(ext.target).toEqual({ kind: "external", url: "https://x.org/y" });
  });

  it("an empty markdown link is treated as a stub (lenient)", () => {
    const b = parseBookspace("- [Old style]()\n");
    expect(all(b)[0].target).toBeNull();
    expect(all(b)[0].title).toBe("Old style");
  });

  it("frontmatter only counts at the very top; a later --- is a separator", () => {
    const b = parseBookspace("- A\n\n---\n\n# P\n- B\n");
    expect(b.nodes.map((n) => n.type)).toEqual(["entry", "separator", "part", "entry"]);
    const c = parseBookspace("---\nbookspaceTitle: T\n---\n- A\n---\n- B\n");
    expect(c.options.title).toBe("T");
    expect(c.nodes.map((n) => n.type)).toEqual(["entry", "separator", "entry"]);
  });

  it("nesting works for 2-space, 4-space, mixed and tab indents", () => {
    const b = parseBookspace("- A\n  - A1\n    - A1a\n  - A2\n- B\n\t- B1\n");
    const [a, bb] = b.nodes as Entry[];
    expect(a.children.map((c) => c.title)).toEqual(["A1", "A2"]);
    expect(a.children[0].children.map((c) => c.title)).toEqual(["A1a"]);
    expect(bb.children.map((c) => c.title)).toEqual(["B1"]);
    const m = parseBookspace("- A\n    - A1\n  - A2\n");
    expect((m.nodes[0] as Entry).children.map((c) => c.title)).toEqual(["A1", "A2"]);
  });

  it("a part or separator closes any open nesting", () => {
    const b = parseBookspace("- A\n  - A1\n# P\n  - Indented but no parent\n");
    expect(b.nodes.map((n) => n.type)).toEqual(["entry", "part", "entry"]);
  });

  it("ignores code fences and comments, warns about unknown lines", () => {
    const b = parseBookspace("```\n- not an item\n```\n<!-- note -->\n<!--\nmulti\n-->\n- Real\nstray text\n");
    expect(all(b).map((e) => e.title)).toEqual(["Real"]);
    expect(b.warnings).toHaveLength(1);
    expect(b.warnings[0]).toContain("stray text");
  });

  it("options: block lists, flow lists, bad values fall back with a warning", () => {
    const b = parseBookspace(
      "---\nbookspaceVersion: 2\nbookspaceNumbered: true\nbookspaceExpand: 2\nbookspaceStubs: [draft, empty]\nbookspaceExclude:\n  - theme\n  - build\nbookspaceNewPages: nope\n---\n",
    );
    expect(b.options.version).toBe(2);
    expect(b.options.numbered).toBe(true);
    expect("expand" in b.options).toBe(false);
    expect(b.options.stubs).toEqual(["draft", "empty"]);
    expect(b.options.exclude).toEqual(["theme", "build"]);
    expect(b.options.newPages).toBe("parent");
    expect(b.warnings.some((w) => w.startsWith("bookspaceNewPages"))).toBe(true);
  });

  it("source line numbers are kept", () => {
    const b = parseBookspace("---\nbookspaceVersion: 1\n---\n\n# P\n- A\n  - B\n");
    expect(b.nodes[0]).toMatchObject({ type: "part", line: 4 });
    expect((b.nodes[1] as Entry).line).toBe(5);
    expect((b.nodes[1] as Entry).children[0].line).toBe(6);
  });
});

describe("robustness", () => {
  it("links with parentheses and link titles", () => {
    const b = parseBookspace('- [Foo](./a_(b).md)\n- [Bar](./c.md "A title")\n- [Baz](<./d e.md>)\n');
    const [foo, bar, baz] = all(b);
    expect(foo.target).toEqual({ kind: "md", path: "./a_(b).md" });
    expect(bar.target).toEqual({ kind: "md", path: "./c.md" });
    expect(baz.target).toEqual({ kind: "md", path: "./d e.md" });
    expect(b.warnings).toEqual([]);
  });

  it("a link followed by other text becomes a stub and warns", () => {
    const b = parseBookspace("- [[A]] - short description\n- [B](./b.md) (draft)\n");
    expect(all(b).map((e) => e.target)).toEqual([null, null]);
    expect(b.warnings).toHaveLength(2);
  });

  it("yaml: trailing comments, numeric titles, BOM", () => {
    const b = parseBookspace("﻿---\nbookspaceExpand: all # everything\nbookspaceTitle: 2024\n---\n- A\n");
    expect(b.options.title).toBe("2024");
    expect(b.warnings).toEqual([]);
    expect(all(b)).toHaveLength(1);
  });
});

describe("bookspaceCollapsible", () => {
  it("defaults to false (a static list) and parses true", () => {
    expect(parseBookspace("- A\n").options.collapsible).toBe(false);
    expect(parseBookspace("---\nbookspaceCollapsible: true\n---\n").options.collapsible).toBe(true);
    const bad = parseBookspace("---\nbookspaceCollapsible: maybe\n---\n");
    expect(bad.options.collapsible).toBe(false);
    expect(bad.warnings[0]).toContain("bookspaceCollapsible");
  });
});

describe("quoted YAML scalars", () => {
  it("unescapes doubled single quotes and escaped double quotes", () => {
    expect(parseBookspace("---\nbookspaceTitle: 'It''s here'\n---\n").options.title).toBe("It's here");
    expect(parseBookspace('---\nbookspaceTitle: "say \\"hi\\""\n---\n').options.title).toBe('say "hi"');
  });
});

describe("titled flag", () => {
  it("is false only for bare wikilinks (including an empty alias)", () => {
    const { nodes } = parseBookspace("- [[A]]\n- [[B|]]\n- [[C|Shown]]\n- [D](d.md)\n- Stub\n");
    const flags = nodes.map((n: any) => [n.title, n.titled]);
    expect(flags).toEqual([["A", false], ["B", false], ["Shown", true], ["D", true], ["Stub", true]]);
  });
});
