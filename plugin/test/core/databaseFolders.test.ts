import { describe, expect, it } from "vitest";
import { buildRowNotes } from "../../src/core/rowNotes";
import { baseTitle, coveredByListedDatabase, databaseFolders, databaseOf, extOf, fileBadge, groupUnsorted } from "../../src/core/databaseFolders";
import { buildRows, pagePaths, referencedPaths, type Resolver } from "../../src/core/model";
import { parseBookspace } from "../../src/core/parser";
import { bookProgress } from "../../src/progress/progressCore";

describe("extOf and fileBadge", () => {
  it("lower-cases the extension and handles none", () => {
    expect(extOf("a/B.BASE")).toBe("base");
    expect(extOf("a/b.tar.gz")).toBe("gz");
    expect(extOf("a/README")).toBe("");
    expect(extOf("a/.hidden")).toBe("");
  });

  it("badges are upper-case with a short label", () => {
    expect(fileBadge("base")).toEqual({ text: "BASE", label: "Obsidian Base" });
    expect(fileBadge("pdf")).toEqual({ text: "PDF", label: "File type: PDF" });
    expect(fileBadge("canvas").text).toBe("CANVAS");
    expect(fileBadge("PNG").text).toBe("PNG");
  });
});

describe("baseTitle", () => {
  it("is the folder name when the .base sits in a subfolder (emoji and spaces kept)", () => {
    expect(baseTitle("Book/🤼 Sociology concepts/Sociology concepts Base.base", "Book")).toBe("🤼 Sociology concepts");
    expect(baseTitle("Book/a/b/x.base", "Book")).toBe("b");
  });

  it("is the file name without the extension in the book's own root folder", () => {
    expect(baseTitle("Book/Overview.base", "Book")).toBe("Overview");
    expect(baseTitle("Overview.BASE", "")).toBe("Overview");
    expect(baseTitle("My.notes.base", "")).toBe("My.notes");
  });
});

describe("databaseFolders", () => {
  const files = [
    "Book/x.base",
    "Book/Concepts/b.base",
    "Book/Concepts/a.base",
    "Book/Concepts/n.md",
    "Book/Concepts/Inner/i.BASE",
    "Book/Skip/s.base",
    "Book/Skip/Deeper/d.base",
  ];

  it("finds folders that directly contain a .base, never the book's root", () => {
    const m = databaseFolders(files, "Book", []);
    expect([...m.keys()].sort()).toEqual(["Book/Concepts", "Book/Concepts/Inner", "Book/Skip", "Book/Skip/Deeper"]);
  });

  it("uses the first .base by name when a folder has several", () => {
    expect(databaseFolders(files, "Book", []).get("Book/Concepts")).toBe("Book/Concepts/a.base");
  });

  it("skips folders under an excluded folder name", () => {
    expect([...databaseFolders(files, "Book", ["Skip"]).keys()].sort()).toEqual(["Book/Concepts", "Book/Concepts/Inner"]);
  });

  it("works for a book at the vault root", () => {
    expect([...databaseFolders(["r.base", "F/f.base"], "", []).keys()]).toEqual(["F"]);
  });

  it("databaseOf: the deepest database folder wins", () => {
    const m = databaseFolders(files, "Book", []);
    expect(databaseOf("Book/Concepts/n.md", m)).toBe("Book/Concepts");
    expect(databaseOf("Book/Concepts/Inner/z.md", m)).toBe("Book/Concepts/Inner");
    expect(databaseOf("Book/Concepts/Other/z.md", m)).toBe("Book/Concepts");
    expect(databaseOf("Book/loose.md", m)).toBeNull();
  });
});

describe("groupUnsorted", () => {
  const dbs = new Map([
    ["Book/Concepts", "Book/Concepts/C.base"],
    ["Book/Concepts/Inner", "Book/Concepts/Inner/I.base"],
    ["Book/Other", "Book/Other/O.base"],
  ]);
  const pages = ["Book/loose.md", "Book/Concepts/a.md", "Book/Concepts/b.md", "Book/Concepts/Inner/c.md", "Book/Other/d.md"];

  it("collapses each database folder's pages into one row; nested folders get their own", () => {
    expect(groupUnsorted(pages, dbs, new Set())).toEqual([
      { kind: "database", folder: "Book/Concepts", base: "Book/Concepts/C.base" },
      { kind: "database", folder: "Book/Concepts/Inner", base: "Book/Concepts/Inner/I.base" },
      { kind: "page", path: "Book/loose.md" },
      { kind: "database", folder: "Book/Other", base: "Book/Other/O.base" },
    ]);
  });

  it("listed pages stay out; every folder row stays while its .base is unlisted", () => {
    const out = groupUnsorted(pages, dbs, new Set(["Book/Concepts/a.md", "Book/Other/d.md", "Book/loose.md"]));
    expect(out.map((i) => (i.kind === "page" ? i.path : i.folder))).toEqual(["Book/Concepts", "Book/Concepts/Inner", "Book/Other"]);
  });

  it("keeps the folder row even when every member is listed", () => {
    const listed = new Set(["Book/Concepts/a.md", "Book/Concepts/b.md", "Book/Concepts/Inner/c.md"]);
    expect(groupUnsorted(pages, dbs, listed).map((i) => (i.kind === "page" ? i.path : i.folder))).toEqual(["Book/Concepts", "Book/Concepts/Inner", "Book/loose.md", "Book/Other"]);
  });

  it("hides the folder row when the manifest lists the .base itself", () => {
    const out = groupUnsorted(pages, dbs, new Set(["Book/Concepts/C.base"]));
    expect(out.some((i) => i.kind === "database" && i.folder === "Book/Concepts")).toBe(false);
  });

  it("with no database folders it is just the unlisted pages, sorted", () => {
    expect(groupUnsorted(["b.md", "a.md", "c.md"], new Map(), new Set(["c.md"]))).toEqual([
      { kind: "page", path: "a.md" },
      { kind: "page", path: "b.md" },
    ]);
  });
});

describe("progress counting ignores non-Markdown files", () => {
  const resolver: Resolver = {
    resolve(t) {
      const link = t.kind === "wikilink" ? t.link : t.kind === "md" ? t.path : "";
      const ext = link.includes(".") ? link.split(".").pop()! : undefined;
      return { path: link, empty: false, ...(ext && ext !== "md" ? { ext } : {}) };
    },
  };
  const book = parseBookspace("- [[a.md]]\n- [[Folder/x.base]]\n- [Doc](d.pdf)\n");

  it("referencedPaths lists every file, pagePaths only the Markdown pages", () => {
    expect([...referencedPaths(book, resolver)].sort()).toEqual(["Folder/x.base", "a.md", "d.pdf"]);
    expect([...pagePaths(book, resolver)]).toEqual(["a.md"]);
  });

  it("stored read paths of other file types are ignored in the percentage", () => {
    const p = bookProgress(pagePaths(book, resolver), new Set(["a.md", "Folder/x.base", "d.pdf"]));
    expect(p).toEqual({ read: 1, total: 1, percent: 100 });
  });

  it("rows carry the extension for non-Markdown files only", () => {
    const rows = buildRows(book, resolver, { mode: "expanded", toggled: new Set(), filter: "", activePath: null });
    expect(rows.map((r) => (r.kind === "entry" ? r.ext : "x"))).toEqual([null, "base", "pdf"]);
  });
});

describe("coveredByListedDatabase", () => {
  const dbs = new Map([
    ["Soc/Logic", "Soc/Logic/Logic Base.base"],
    ["Soc/Logic/Inner", "Soc/Logic/Inner/Inner Base.base"],
  ]);
  const cover = (path: string, ...listed: string[]) => coveredByListedDatabase(path, dbs, new Set(listed), "Soc");

  it("marks a page whose database's .base is listed, with the folder name", () => {
    expect(cover("Soc/Logic/Truth.md", "Soc/Logic/Truth.md", "Soc/Logic/Logic Base.base")).toEqual({ baseTitle: "Logic" });
  });
  it("does not mark when the .base is not listed or the page is outside any database", () => {
    expect(cover("Soc/Logic/Truth.md", "Soc/Logic/Truth.md")).toBeNull();
    expect(cover("Soc/Plain/x.md", "Soc/Logic/Logic Base.base")).toBeNull();
  });
  it("uses the deepest database: an outer .base does not cover a nested page", () => {
    expect(cover("Soc/Logic/Inner/Deep.md", "Soc/Logic/Logic Base.base")).toBeNull();
    expect(cover("Soc/Logic/Inner/Deep.md", "Soc/Logic/Inner/Inner Base.base")).toEqual({ baseTitle: "Inner" });
  });
});

describe("buildRows covering", () => {
  const resolver: Resolver = { resolve: (t) => (t.kind === "wikilink" ? { path: t.link, empty: false, ...(t.link.endsWith(".base") ? { ext: "base" } : {}) } : null) };
  const dbs = new Map([["Logic", "Logic/L.base"]]);
  const rowsOf = (text: string) => {
    const book = parseBookspace(text);
    const listed = referencedPaths(book, resolver);
    const state = { mode: "expanded" as const, toggled: new Set<string>(), filter: "", activePath: null };
    return buildRows(book, resolver, state, undefined, (r) => buildRowNotes(r.ext ? null : coveredByListedDatabase(r.path, dbs, listed, ""), null, "", () => null));
  };
  const marked = (text: string) => rowsOf(text).flatMap((r) => (r.kind === "entry" && r.notes ? [r.label] : []));

  it("marks pages before or after the .base, nested, or listed twice, never the .base itself", () => {
    expect(marked("- [[Logic/A.md]]\n- [[Logic/L.base]]\n")).toEqual(["A.md"]);
    expect(marked("- [[Logic/L.base]]\n  - [[Logic/A.md]]\n- [[Logic/A.md]]\n")).toEqual(["A.md", "A.md"]);
    expect(marked("# Part\n- [[Logic/L.base]]\n- [[Logic/L.base]]\n- [[Logic/A.md]]\n")).toEqual(["A.md"]);
  });
  it("marks nothing without the .base, and not stubs", () => {
    expect(marked("- [[Logic/A.md]]\n")).toEqual([]);
    expect(marked("- [[Logic/L.base]]\n- Draft\n")).toEqual([]);
  });
});
