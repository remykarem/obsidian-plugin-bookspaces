import { describe, expect, it } from "vitest";
import { findConflict, planMdLink, planMissingTarget, planWikiLink } from "../../src/bookCreation/missingTarget";
import { planNewPage } from "../../src/bookCreation/newPage";
import { parseBookspace } from "../../src/core/parser";

const path = (rel: string, folder = "Book") => {
  const p = planMdLink(rel, folder);
  return p.ok && p.kind === "path" ? p.path : null;
};

describe("planMdLink", () => {
  it("resolves relative to the book folder", () => {
    expect(path("./ch1/a.md")).toBe("Book/ch1/a.md");
    expect(path("a.md", "")).toBe("a.md");
    expect(path("./x/./y/a.md")).toBe("Book/x/y/a.md");
  });
  it("decodes URL escapes and drops anchors", () => {
    expect(path("./My%20Note.md#sec")).toBe("Book/My Note.md");
    expect(path("./a.md?x=1")).toBe("Book/a.md");
  });
  it("refuses non-md, empty, bad escapes and BOOKSPACE.md", () => {
    for (const r of ["./a.txt", "./a", "", "  ", "./.md", "./%E0%A4%A.md", "./BOOKSPACE.md", "./x/bookspace.MD", "./"]) {
      expect(path(r), r).toBeNull();
    }
  });
  it("accepts .MD in any case", () => expect(path("./A.MD")).toBe("Book/A.MD"));
  it("refuses escapes, absolute paths, backslashes and trailing spaces", () => {
    const bad = [
      "../a.md", "./../a.md", "a/../../a.md", "a/..", "/etc/a.md", "//a.md", "C:/a.md", "c:a.md",
      "%2e%2e/a.md", "%2E%2E%2Fa.md", "./%2e%2e/a.md", "..%2fa.md", "a\\b.md", "..\\a.md", "%5Ca.md",
      "./dir /a.md", "./a.md ", "./a./b.md", "%2fa.md", "./a%00.md", "./a:b.md",
    ];
    for (const r of bad) expect(path(r), r).toBeNull();
  });
  it("keeps a double-encoded name literal rather than decoding twice", () => {
    expect(path("./%252e%252e/a.md")).toBe("Book/%2e%2e/a.md");
  });
  it("fuzz: a success never escapes the folder or contains unsafe segments", () => {
    const pieces = ["..", ".", "a", "%2e%2e", "%2f", "%5c", "\\", "/", " ", "b.md", ".md", "%20", "#x", "?q", "C:", "%00", "é"];
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    for (let i = 0; i < 20000; i++) {
      const rel = Array.from({ length: 1 + rnd(6) }, () => pieces[rnd(pieces.length)]).join(rnd(2) ? "/" : "");
      const p = planMdLink(rel, "Book");
      if (!p.ok || p.kind !== "path") continue;
      expect(p.path.startsWith("Book/"), rel).toBe(true);
      const segs = p.path.split("/");
      for (const s of segs) {
        expect(s === ".." || s === "" || s === "." || /[\\:*?"<>|]/.test(s) || s !== s.trim(), `${rel} -> ${p.path}`).toBe(false);
      }
      expect(p.path.toLowerCase().endsWith(".md")).toBe(true);
    }
  });
});

describe("planWikiLink", () => {
  it("bare names keep case and spaces and get .md", () => {
    expect(planWikiLink("My Note")).toEqual({ ok: true, kind: "name", name: "My Note.md" });
    expect(planWikiLink("Note.md")).toEqual({ ok: true, kind: "name", name: "Note.md" });
    expect(planWikiLink("v2.5 plan")).toEqual({ ok: true, kind: "name", name: "v2.5 plan.md" });
  });
  it("honours a folder path in the link", () => {
    expect(planWikiLink("sub/Deep Note")).toEqual({ ok: true, kind: "path", path: "sub/Deep Note.md" });
  });
  it("refuses unsafe or non-markdown names", () => {
    for (const l of ["../x", "a/../x", "/x", "a//b", "pic.png", "doc.PDF", "", "  ", "a\\b", "a:b", "x/", "a /b", ".", "Note "]) {
      const r = planWikiLink(l);
      // "Note " is trimmed (links are trimmed by Obsidian)
      if (l === "Note ") expect(r.ok).toBe(true);
      else expect(r.ok, l).toBe(false);
    }
  });
  it("refuses external targets", () => {
    expect(planMissingTarget({ kind: "external", url: "https://x" }, "").ok).toBe(false);
  });
});

describe("findConflict", () => {
  const files = ["Book/a.md", "Other/Note.md", "x/y.md"];
  it("matches case-insensitively", () => expect(findConflict(files, "book/A.MD", false)).toMatch(/exists/));
  it("treats a bare name found elsewhere as ambiguous", () => {
    expect(findConflict(files, "Book/note.md", true)).toMatch(/More than one/);
    expect(findConflict(files, "Book/note.md", false)).toBeNull();
  });
  it("refuses a path under an existing file", () => expect(findConflict(files, "x/y.md/z.md", false)).toMatch(/not a folder/));
  it("allows a free path", () => expect(findConflict(files, "Book/new.md", true)).toBeNull());
});

describe("planNewPage with a fixed file name", () => {
  const src = "# Part One\n- [[Parent]]\n  - [[Child Note]]\n";
  const book = parseBookspace(src);
  const base = { nodes: book.nodes, bookRoot: "Book", mode: "parent" as const, exists: () => false };
  it("uses the link's name in the parent's folder", () => {
    const p = planNewPage({ ...base, line: 2, fixedFileName: "Child Note.md", resolvedPath: (e) => (e.title === "Parent" ? "Book/ch/Parent.md" : null) });
    expect(p?.path).toBe("Book/ch/Child Note.md");
  });
  it("falls back to the part folder, or the root in root mode", () => {
    const r = () => null;
    expect(planNewPage({ ...base, line: 1, fixedFileName: "Parent.md", resolvedPath: r })?.path).toBe("Book/Part One/Parent.md");
    expect(planNewPage({ ...base, mode: "root", line: 1, fixedFileName: "Parent.md", resolvedPath: r })?.path).toBe("Book/Parent.md");
  });
  it("still refuses linked entries without the option", () => {
    expect(planNewPage({ ...base, line: 1, resolvedPath: () => null })).toBeNull();
  });
});
