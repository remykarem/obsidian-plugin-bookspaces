import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBookspace, walkEntries, type Entry, type Node } from "../../src/core/parser";
import { planNewPage, sanitiseFileName, type NewPageInput } from "../../src/bookCreation/newPage";

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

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
  const nodes = parseBookspace(src).nodes;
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
const doc = (body: string) => `---\nbookspaceVersion: 1\n---\n\n${body}\n`;

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("sanitiseFileName", () => {
  it("keeps the title as typed", () => {
    expect(sanitiseFileName("Key exchange + hybrid encryption")).toBe("Key exchange + hybrid encryption");
    expect(sanitiseFileName("OAuth 2.0")).toBe("OAuth 2.0");
    expect(sanitiseFileName("Café Über")).toBe("Café Über");
    expect(sanitiseFileName("数学 入門")).toBe("数学 入門");
  });
  it("drops every forbidden character", () => {
    for (const c of '\\/:*?"<>|#^[]') expect(sanitiseFileName(`a${c}b`)).toBe("ab");
    expect(sanitiseFileName("DoS / DDoS")).toBe("DoS DDoS");
    expect(sanitiseFileName("a\u0000b\tc")).toBe("ab c");
  });
  it("collapses whitespace runs and trims", () => {
    expect(sanitiseFileName("  a \n\t  b  ")).toBe("a b");
  });
  it("strips leading and trailing dots and spaces", () => {
    expect(sanitiseFileName("..hidden. .")).toBe("hidden");
    expect(sanitiseFileName("v1.2.")).toBe("v1.2");
    expect(sanitiseFileName("...")).toBe("Untitled");
  });
  it("marks Windows reserved names with a trailing underscore", () => {
    expect(sanitiseFileName("CON")).toBe("CON_");
    expect(sanitiseFileName("nul")).toBe("nul_");
    expect(sanitiseFileName("Com1")).toBe("Com1_");
    expect(sanitiseFileName("LPT9.txt")).toBe("LPT9.txt_");
    expect(sanitiseFileName("Console")).toBe("Console");
    expect(sanitiseFileName("COM10")).toBe("COM10");
  });
  it("falls back to Untitled", () => {
    expect(sanitiseFileName("???")).toBe("Untitled");
    expect(sanitiseFileName("")).toBe("Untitled");
    expect(sanitiseFileName("  ")).toBe("Untitled");
  });
  it("caps at 100 bytes on a character boundary, for any script", () => {
    for (const t of ["日本語".repeat(40), "a".repeat(400), "é".repeat(300), "😀x".repeat(100), "a ".repeat(100)]) {
      const s = sanitiseFileName(t);
      expect(bytes(s)).toBeLessThanOrEqual(100);
      expect(s).toBe(s.trim());
      expect(s.includes("\ufffd")).toBe(false);
    }
    expect(sanitiseFileName("😀".repeat(50))).toBe("😀".repeat(25));
  });
  it("fuzz: never forbidden, never over 100 bytes, never empty, idempotent", () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const alphabet = [..."ab Z0.. \t\\/:*?\"<>|#^[]\u0000é数😀-_CONcomlpt1"];
    for (let i = 0; i < 3000; i++) {
      const len = Math.floor(rnd() * 160);
      let t = "";
      for (let j = 0; j < len; j++) t += alphabet[Math.floor(rnd() * alphabet.length)];
      const s = sanitiseFileName(t);
      expect(s).not.toMatch(/[\\/:*?"<>|#^[\]\u0000-\u001f]/);
      expect(s).not.toMatch(/^[ .]|[ .]$|\s{2}/);
      expect(bytes(s)).toBeLessThanOrEqual(100);
      expect(s.length).toBeGreaterThan(0);
      expect(sanitiseFileName(s)).toBe(s);
    }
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
    expect(p).toEqual({ path: "a/b/sub/Child stub.md", folder: "a/b/sub", fileName: "Child stub.md" });
  });
  it("stub under a stub parent uses the linked grandparent", () => {
    expect(plan(book, "Grandchild stub", { bookRoot: "a/b" })?.path).toBe("a/b/sub/Grandchild stub.md");
  });
  it("stub directly under a part goes in the part folder", () => {
    expect(plan(book, "Plain stub", { bookRoot: "a/b" })?.path).toBe("a/b/Part One/Plain stub.md");
  });
  it("stub before the first part goes in the book root", () => {
    expect(plan(book, "Early stub", { bookRoot: "a/b" })?.path).toBe("a/b/Early stub.md");
  });
  it("empty bookRoot never yields a leading slash", () => {
    expect(plan(book, "Early stub")?.path).toBe("Early stub.md");
    expect(plan(book, "Plain stub")?.path).toBe("Part One/Plain stub.md");
    expect(plan(book, "Child stub")?.path).toBe("sub/Child stub.md");
    expect(plan(book, "Child stub", { mode: "root" })).toMatchObject({ folder: "", path: "Child stub.md" });
  });
  it("duplicate part names resolve to the same folder", () => {
    expect(plan(book, "Dup stub")?.path).toBe("Part One/Dup stub.md");
  });
  it("root mode ignores ancestors and parts", () => {
    expect(plan(book, "Child stub", { bookRoot: "a/b", mode: "root" })?.path).toBe("a/b/Child stub.md");
  });
  it("folderOverride wins over mode", () => {
    const p = plan(book, "Child stub", { bookRoot: "a/b", folderOverride: "x/y/", mode: "parent" });
    expect(p).toEqual({ path: "x/y/Child stub.md", folder: "x/y", fileName: "Child stub.md" });
    expect(plan(book, "Child stub", { folderOverride: "" })?.path).toBe("Child stub.md");
  });
  it("adds a space-number suffix on collisions", () => {
    const taken = new Set(["Part One/Plain stub.md", "Part One/Plain stub 2.md"]);
    expect(plan(book, "Plain stub", { exists: (p) => taken.has(p) })?.path).toBe("Part One/Plain stub 3.md");
    expect(plan(book, "Plain stub", { exists: (p) => p === "Part One/Plain stub.md" })?.fileName).toBe(
      "Plain stub 2.md",
    );
  });
  it("handles unicode titles", () => {
    const b = doc("# Ünï\n\n- 数学 入門");
    expect(plan(b, "数学 入門", { bookRoot: "k" })?.path).toBe("k/Ünï/数学 入門.md");
  });
  it("wikilink ancestors that don't resolve are skipped", () => {
    const b = doc("# P\n\n- [[Note]]\n  - Kid");
    expect(plan(b, "Kid")?.path).toBe("P/Kid.md");
  });
  it("returns null for non-stubs and bad lines", () => {
    const nodes = parseBookspace(book).nodes;
    const base = { nodes, bookRoot: "", mode: "parent" as const, resolvedPath: resolver(""), exists: () => false };
    expect(planNewPage({ ...base, line: lineOf(nodes, "Linked") })).toBeNull();
    expect(planNewPage({ ...base, line: 9999 })).toBeNull();
    expect(planNewPage({ ...base, line: -1 })).toBeNull();
    expect(planNewPage({ ...base, line: 0 })).toBeNull();
  });
  it("does not mutate inputs", () => {
    const nodes = parseBookspace(book).nodes;
    const before = JSON.stringify(nodes);
    planNewPage({ nodes, line: lineOf(nodes, "Child stub"), bookRoot: "r", mode: "parent", resolvedPath: resolver("r"), exists: () => false });
    expect(JSON.stringify(nodes)).toBe(before);
  });
});

describe("real fixtures", () => {
  it("cybersecurity: Credential bypass is linked, so test a stub under the stub parent Exploits", () => {
    const src = fixture("cybersecurity.BOOKSPACE.md");
    const nodes = parseBookspace(src).nodes;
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
    expect(p.folder).toBe("Book/Exploits");
    expect(p.fileName).toBe(`${sanitiseFileName(stubKid!.title)}.md`);
  });
  it("cybersecurity: a stub under a linked parent lands in that parent's folder", () => {
    const src = fixture("cybersecurity.BOOKSPACE.md");
    const nodes = parseBookspace(src).nodes;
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
    const src = fixture("cybersecurity.BOOKSPACE.md");
    const nodes = parseBookspace(src).nodes;
    let stub: Entry | undefined;
    walkEntries(nodes, (e) => {
      if (!stub && e.target === null) stub = e;
    });
    const p = planNewPage({ nodes, line: stub!.line, bookRoot: "Book", mode: "root", resolvedPath: resolver("Book"), exists: () => false })!;
    expect(p.folder).toBe("Book");
  });
  it("number-theory: stubs under the stub parent Group-like use the part folder", () => {
    const nodes = parseBookspace(fixture("number-theory.BOOKSPACE.md")).nodes;
    const gl = (() => {
      let r: Entry | undefined;
      walkEntries(nodes, (e) => {
        if (e.title === "Group-like") r = e;
      });
      return r!;
    })();
    expect(gl.target).toBeNull();
    const p = planNewPage({ nodes, line: gl.line, bookRoot: "", mode: "parent", resolvedPath: resolver(""), exists: () => false })!;
    expect(p.path).toBe("Algebraic structures/Group-like.md");
  });
});

describe("planNewPage names", () => {
  it("keeps spaces, case and punctuation, drops forbidden characters", () => {
    const b = doc("# Q&A: Part?\n\n- What is TCP/IP? (Intro) #1\n- CON");
    expect(plan(b, "What is TCP/IP? (Intro) #1")?.path).toBe("Q&A Part/What is TCPIP (Intro) 1.md");
    expect(plan(b, "CON")?.fileName).toBe("CON_.md");
  });
  it("collisions are case-insensitive by the caller and use a space suffix", () => {
    const b = doc("- Note");
    const taken = new Set(["note.md", "note 2.md"]);
    const exists = (p: string) => taken.has(p.toLowerCase());
    expect(plan(b, "Note", { exists })?.fileName).toBe("Note 3.md");
  });
});
