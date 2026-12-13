import { describe, expect, it } from "vitest";
import { owningRoot } from "../../src/core/bookRoots";
import { buildRowNotes, noteText, notesLabel, notesTitle } from "../../src/core/rowNotes";
import { buildRows, type Resolver } from "../../src/core/model";
import { parseBookspace } from "../../src/core/parser";

const titles: Record<string, string> = { X: "Ex", "X/Y": "Why", Z: "Zed" };
const titleOf = (r: string) => titles[r] ?? null;

describe("owningRoot", () => {
  it("is the deepest root containing the path, else null", () => {
    expect(owningRoot(["X", "X/Y", "Z"], "X/Y/a.md")).toBe("X/Y");
    expect(owningRoot(["X", "X/Y", "Z"], "X/a.md")).toBe("X");
    expect(owningRoot(["X", "Z"], "Q/a.md")).toBeNull();
    expect(owningRoot(["X", "XY"], "XY/a.md")).toBe("XY");
  });
});

describe("buildRowNotes", () => {
  const db = { baseTitle: "Logic" };
  it("adds the Bookspace note for another book's file, text with a capital B", () => {
    const n = buildRowNotes(null, "Z", "X", titleOf);
    expect(n).toEqual([{ kind: "bookspace", title: "Zed" }]);
    expect(noteText(n[0])).toBe("In the Zed Bookspace");
  });
  it("has no note for the same root, outside every Bookspace, or an unknown title", () => {
    expect(buildRowNotes(null, "X", "X", titleOf)).toEqual([]);
    expect(buildRowNotes(null, null, "X", titleOf)).toEqual([]);
    expect(buildRowNotes(null, "Q", "X", titleOf)).toEqual([]);
  });
  it("puts the database note first and joins texts", () => {
    const n = buildRowNotes(db, "Z", "X", titleOf);
    expect(n.map((x) => x.kind)).toEqual(["database", "bookspace"]);
    expect(notesTitle(n)).toBe("Also in the Logic database\nIn the Zed Bookspace");
    expect(notesLabel(n)).toBe("Also in the Logic database. In the Zed Bookspace");
    expect(buildRowNotes(db, null, "X", titleOf)).toEqual([{ kind: "database", baseTitle: "Logic" }]);
  });
  it("nested roots: parent X sees a file in Y as Y; X inside Y sees a file in Y outside X as Y", () => {
    expect(buildRowNotes(null, owningRoot(["X", "X/Y"], "X/Y/a.md"), "X", titleOf)).toEqual([{ kind: "bookspace", title: "Why" }]);
    expect(buildRowNotes(null, owningRoot(["X/Y", "X"], "X/a.md"), "X/Y", titleOf)).toEqual([{ kind: "bookspace", title: "Ex" }]);
    expect(buildRowNotes(null, owningRoot(["X", "X/Y"], "X/a.md"), "X/Y", titleOf)).toEqual([{ kind: "bookspace", title: "Ex" }]);
  });
});

describe("buildRows notes", () => {
  const resolver: Resolver = { resolve: (t) => (t.kind === "wikilink" && t.link !== "Ghost" ? { path: t.link, empty: false, ...(t.link.endsWith(".pdf") ? { ext: "pdf" } : {}) } : null) };
  const roots = ["X", "Z"];
  const rows = buildRows(
    parseBookspace("- [[Z/a.md]]\n- [[Z/f.pdf]]\n- [[X/b.md]]\n- [[Ghost]]\n- Draft\n- [Ext](https://e.com)\n- [[Q/c.md]]\n"),
    resolver,
    { mode: "expanded", toggled: new Set(), filter: "", activePath: null },
    undefined,
    (r) => buildRowNotes(null, owningRoot(roots, r.path), "X", titleOf),
  );
  it("marks real files of another book (any type), not stubs, missing, external, own or unowned", () => {
    expect(rows.flatMap((r) => (r.kind === "entry" ? [[r.label, r.notes?.length ?? 0]] : []))).toEqual([
      ["a.md", 1], ["f.pdf", 1], ["b.md", 0], ["Ghost", 0], ["Draft", 0], ["Ext", 0], ["c.md", 0],
    ]);
  });
});
