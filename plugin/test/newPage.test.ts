import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSyllabus, walkEntries, type Entry, type Node } from "../src/parser";
import { planNewPage, slugify, type NewPageInput } from "../src/newPage";

const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

function resolver(bookRoot: string) {
  return (e: Entry): string | null => {
    if (!e.target || e.target.kind !== "md") return null;
    const rel = e.target.path.replace(/^\.\//, "");
    return bookRoot ? `${bookRoot}/${rel}` : rel;
  };
}
function lineOf(nodes: Node[], title: string, nth = 0): number {
  const hits: number[] = [];
  walkEntries(nodes, (e) => e.title === title && hits.push(e.line));
  return hits[nth];
}
function plan(src: string, title: string, over: Partial<NewPageInput> = {}, nth = 0) {
  const nodes = parseSyllabus(src).nodes;
  const bookRoot = over.bookRoot ?? "";
  return planNewPage({
    nodes,
    line: lineOf(nodes, title, nth),
    bookRoot,
    mode: "parent",
    resolvedPath: resolver(bookRoot),
    exists: () => false,
    ...over,
  });
}
const doc = (body: string) => `---\nsyllabusVersion: 1\n---\n\n${body}\n`;

describe("slugify", () => {
  it("handles the spec examples", () => {
    expect(slugify("DoS / DDoS")).toBe("dos-ddos");
    expect(slugify("Key exchange + hybrid encryption")).toBe("key-exchange-hybrid-encryption");
    expect(slugify("OAuth 2.0")).toBe("oauth-20");
  });
  it("collapses and trims hyphens, keeps unicode", () => {
    expect(slugify("  --A -- B--  ")).toBe("a-b");
    expect(slugify("Café Über")).toBe("café-über");
    expect(slugify("数学 入門")).toBe("数学-入門");
  });
  it("falls back to untitled", () => {
    expect(slugify("???")).toBe("untitled");
    expect(slugify("")).toBe("untitled");
  });
});

describe("planNewPage", () => {
  const book = doc(
    [
      "- Early stub",
      "",
      "# Part One",
      "",
      "- [Linked](./sub/linked.md)",
      "  - Child stub",
      "    - Grandchild stub",
      "- Plain stub",
      "",
      "# Part One",
      "",
      "- Dup stub",
    ].join("\n"),
  );

  it("nested stub under a linked parent goes in the parent's folder", () => {
    const p = plan(book, "Child stub", { bookRoot: "a/b" });
    expect(p).toEqual({ path: "a/b/sub/child-stub.md", folder: "a/b/sub", fileName: "child-stub.md" });
  });
  it("stub under a stub parent uses the linked grandparent", () => {
    expect(plan(book, "Grandchild stub", { bookRoot: "a/b" })?.path).toBe("a/b/sub/grandchild-stub.md");
  });
  it("stub directly under a part goes in the part folder", () => {
    expect(plan(book, "Plain stub", { bookRoot: "a/b" })?.path).toBe("a/b/part-one/plain-stub.md");
  });
  it("stub before the first part goes in the book root", () => {
    expect(plan(book, "Early stub", { bookRoot: "a/b" })?.path).toBe("a/b/early-stub.md");
  });
  it("empty bookRoot never yields a leading slash", () => {
    expect(plan(book, "Early stub")?.path).toBe("early-stub.md");
    expect(plan(book, "Plain stub")?.path).toBe("part-one/plain-stub.md");
    expect(plan(book, "Child stub")?.path).toBe("sub/child-stub.md");
    expect(plan(book, "Child stub", { mode: "root" })).toMatchObject({ folder: "", path: "child-stub.md" });
  });
  it("duplicate part names resolve to the same folder", () => {
    expect(plan(book, "Dup stub")?.path).toBe("part-one/dup-stub.md");
  });
  it("root mode ignores ancestors and parts", () => {
    expect(plan(book, "Child stub", { bookRoot: "a/b", mode: "root" })?.path).toBe("a/b/child-stub.md");
  });
  it("folderOverride wins over mode", () => {
    const p = plan(book, "Child stub", { bookRoot: "a/b", folderOverride: "x/y/", mode: "parent" });
    expect(p).toEqual({ path: "x/y/child-stub.md", folder: "x/y", fileName: "child-stub.md" });
    expect(plan(book, "Child stub", { folderOverride: "" })?.path).toBe("child-stub.md");
  });
  it("adds -2, -3 on collisions", () => {
    const taken = new Set(["part-one/plain-stub.md", "part-one/plain-stub-2.md"]);
    expect(plan(book, "Plain stub", { exists: (p) => taken.has(p) })?.path).toBe("part-one/plain-stub-3.md");
    expect(plan(book, "Plain stub", { exists: (p) => p === "part-one/plain-stub.md" })?.fileName).toBe(
      "plain-stub-2.md",
    );
  });
  it("handles unicode titles", () => {
    const b = doc("# Ünï\n\n- 数学 入門");
    expect(plan(b, "数学 入門", { bookRoot: "k" })?.path).toBe("k/ünï/数学-入門.md");
  });
  it("wikilink ancestors that don't resolve are skipped", () => {
    const b = doc("# P\n\n- [[Note]]\n  - Kid");
    expect(plan(b, "Kid")?.path).toBe("p/kid.md");
  });
  it("returns null for non-stubs and bad lines", () => {
    const nodes = parseSyllabus(book).nodes;
    const base = { nodes, bookRoot: "", mode: "parent" as const, resolvedPath: resolver(""), exists: () => false };
    expect(planNewPage({ ...base, line: lineOf(nodes, "Linked") })).toBeNull();
    expect(planNewPage({ ...base, line: 9999 })).toBeNull();
    expect(planNewPage({ ...base, line: -1 })).toBeNull();
    expect(planNewPage({ ...base, line: 0 })).toBeNull();
  });
  it("does not mutate inputs", () => {
    const nodes = parseSyllabus(book).nodes;
    const before = JSON.stringify(nodes);
    planNewPage({ nodes, line: lineOf(nodes, "Child stub"), bookRoot: "r", mode: "parent", resolvedPath: resolver("r"), exists: () => false });
    expect(JSON.stringify(nodes)).toBe(before);
  });
});

describe("real fixtures", () => {
  it("cybersecurity: Credential bypass is linked, so test a stub under the stub parent Exploits", () => {
    const src = fixture("cybersecurity.SYLLABUS.md");
    const nodes = parseSyllabus(src).nodes;
    const exploits = (() => {
      let r: Entry | undefined;
      walkEntries(nodes, (e) => {
        if (e.title === "Exploits" && e.target === null) r = e;
      });
      return r!;
    })();
    const stubKid = exploits.children.find((c) => c.target === null);
    expect(stubKid).toBeDefined();
    const p = planNewPage({
      nodes,
      line: stubKid!.line,
      bookRoot: "Book",
      mode: "parent",
      resolvedPath: resolver("Book"),
      exists: () => false,
    })!;
    // Stub parent "Exploits" has no page and no linked grandparent: falls back to the part folder.
    expect(p.folder).toBe("Book/exploits");
    expect(p.fileName).toBe(`${slugify(stubKid!.title)}.md`);
  });
  it("cybersecurity: a stub under a linked parent lands in that parent's folder", () => {
    const src = fixture("cybersecurity.SYLLABUS.md");
    const nodes = parseSyllabus(src).nodes;
    let found: { stub: Entry; parent: Entry } | undefined;
    walkEntries(nodes, (e) => {
      if (!found && e.target?.kind === "md")
        for (const c of e.children) if (c.target === null) found = { stub: c, parent: e };
    });
    if (!found) return;
    const rp = resolver("Book");
    const p = planNewPage({ nodes, line: found.stub.line, bookRoot: "Book", mode: "parent", resolvedPath: rp, exists: () => false })!;
    expect(p.folder).toBe(rp(found.parent)!.replace(/\/[^/]*$/, ""));
  });
  it("cybersecurity: root mode is flat", () => {
    const src = fixture("cybersecurity.SYLLABUS.md");
    const nodes = parseSyllabus(src).nodes;
    let stub: Entry | undefined;
    walkEntries(nodes, (e) => {
      if (!stub && e.target === null) stub = e;
    });
    const p = planNewPage({ nodes, line: stub!.line, bookRoot: "Book", mode: "root", resolvedPath: resolver("Book"), exists: () => false })!;
    expect(p.folder).toBe("Book");
  });
  it("number-theory: stubs under the stub parent Group-like use the part folder", () => {
    const nodes = parseSyllabus(fixture("number-theory.SYLLABUS.md")).nodes;
    const gl = (() => {
      let r: Entry | undefined;
      walkEntries(nodes, (e) => {
        if (e.title === "Group-like") r = e;
      });
      return r!;
    })();
    expect(gl.target).toBeNull();
    const p = planNewPage({ nodes, line: gl.line, bookRoot: "", mode: "parent", resolvedPath: resolver(""), exists: () => false })!;
    expect(p.path).toBe("algebraic-structures/group-like.md");
  });
});

describe("slugify length (reviewer finding)", () => {
  it("keeps slugs well under the 255-byte file name limit, for any script", async () => {
    const { slugify } = await import("../src/newPage");
    for (const title of ["日本語".repeat(40), "a".repeat(400), "é".repeat(300), "😀x".repeat(100)]) {
      const s = slugify(title);
      expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(100);
      expect(s.length).toBeGreaterThan(0);
      expect(s.endsWith("-")).toBe(false);
    }
    expect(slugify("DoS / DDoS")).toBe("dos-ddos");
  });
});
