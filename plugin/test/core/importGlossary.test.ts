import { describe, expect, it } from "vitest";
import { normalizeRoot, resolveImports } from "../../src/core/importGlossary";

const known = ["Guide", "Notes", "Courses/Math", ""];

describe("resolveImports", () => {
  it("keeps known books in list order", () => {
    expect(resolveImports("Guide", ["Notes", "Courses/Math"], known)).toEqual({ roots: ["Notes", "Courses/Math"], warnings: [] });
  });
  it("is empty for an empty list", () => {
    expect(resolveImports("Guide", [], known)).toEqual({ roots: [], warnings: [] });
  });
  it("ignores the book itself with a warning", () => {
    const r = resolveImports("Guide", ["Guide", "Notes"], known);
    expect(r.roots).toEqual(["Notes"]);
    expect(r.warnings).toEqual(['bookspaceImportGlossary: "Guide" is this book itself; ignored']);
  });
  it("ignores a repeat with a warning", () => {
    const r = resolveImports("Guide", ["Notes", "Notes/"], known);
    expect(r.roots).toEqual(["Notes"]);
    expect(r.warnings).toEqual(['bookspaceImportGlossary: "Notes/" is listed twice; ignored']);
  });
  it("ignores a path that is not a known book with a warning", () => {
    const r = resolveImports("Guide", ["Nowhere", "Guide/Sub"], known);
    expect(r.roots).toEqual([]);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings[0]).toContain("is not a book in this vault");
  });
  it("tolerates stray slashes, and the vault root is the empty path", () => {
    expect(normalizeRoot(" /Notes/ ")).toBe("Notes");
    expect(resolveImports("Guide", ["/Notes/", "/"], known).roots).toEqual(["Notes", ""]);
  });
  it("reads only its own list: nothing is followed", () => {
    // The resolver takes one book's list; there is no way to hand it another book's imports.
    expect(resolveImports.length).toBe(3);
  });
});
