import { describe, expect, it } from "vitest";
import { appendPart, appendSeparator, insertPartBelow, insertSeparatorBelow } from "../../src/edits/edits";
import { parseBookspace } from "../../src/core/parser";

const lineOf = (t: string, needle: string) => t.split("\n").findIndex((l) => l.includes(needle));

const BOOK = "# A\n\n- a1\n  - a1x\n    - a1y\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n- b2\n";

describe("insertSeparatorBelow", () => {
  it("goes after the whole subtree of an entry with children", () => {
    const r = insertSeparatorBelow(BOOK, 2)!;
    expect(r.text).toBe("# A\n\n- a1\n  - a1x\n    - a1y\n\n---\n\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n- b2\n");
    expect(r.text.split("\n")[r.line]).toBe("---");
  });

  it("a nested entry (depth 2 and 3) resolves to its top-level ancestor's boundary", () => {
    const want = insertSeparatorBelow(BOOK, 2)!.text;
    expect(insertSeparatorBelow(BOOK, lineOf(BOOK, "a1x"))!.text).toBe(want);
    expect(insertSeparatorBelow(BOOK, lineOf(BOOK, "a1y"))!.text).toBe(want);
  });

  it("a nested entry whose top-level ancestor is followed by --- still takes one, in front of it", () => {
    const t = "- a\n  - b\n    - c\n\n---\n\n- d\n";
    expect(insertSeparatorBelow(t, 1)!.text).toBe("- a\n  - b\n    - c\n\n---\n\n---\n\n- d\n");
    expect(insertSeparatorBelow(t, 2)!.text).toBe("- a\n  - b\n    - c\n\n---\n\n---\n\n- d\n");
    expect(insertPartBelow(t, "P", 2)!.text).toBe("- a\n  - b\n    - c\n\n## P\n\n---\n\n- d\n");
  });

  it("nested inside a part followed by another part: lands at the end of that part", () => {
    const t = "# A\n\n- a\n  - a1\n\n# B\n\n- b\n";
    expect(insertSeparatorBelow(t, 3)!.text).toBe("# A\n\n- a\n  - a1\n\n---\n\n# B\n\n- b\n");
    expect(insertPartBelow(t, "M", 3)!.text).toBe("# A\n\n- a\n  - a1\n\n# M\n\n# B\n\n- b\n");
  });

  it("a nested child in the last list lands at the end of the file; CRLF is kept", () => {
    expect(insertSeparatorBelow("- a\n  - b\n", 1)!.text).toBe("- a\n  - b\n\n---\n");
    expect(insertSeparatorBelow("- a\r\n  - b\r\n- c\r\n", 1)!.text).toBe("- a\r\n  - b\r\n\r\n---\r\n\r\n- c\r\n");
  });

  it("a nested child of the second of two lists never cuts either list", () => {
    const t = "- a\n- b\n  - b1\n- c\n";
    expect(insertSeparatorBelow(t, 2)!.text).toBe("- a\n- b\n  - b1\n\n---\n\n- c\n");
  });

  it("when a separator already follows, the new one goes in front of it (two in a row)", () => {
    const r = insertSeparatorBelow(BOOK, lineOf(BOOK, "a2"))!;
    expect(r.text.match(/^---$/gm)!.length).toBe(BOOK.match(/^---$/gm)!.length + 1);
    expect(r.text).toContain("- a2\n\n---\n\n---\n\n- t1");
  });

  it("works for the last entry of the book", () => {
    const r = insertSeparatorBelow(BOOK, lineOf(BOOK, "b2"))!;
    expect(r.text).toBe(BOOK.trimEnd() + "\n\n---\n");
  });

  it("an entry inside a part: the part's scope ends there, later entries become top level", () => {
    const r = insertSeparatorBelow(BOOK, lineOf(BOOK, "b1"))!;
    expect(r.text).toBe("# A\n\n- a1\n  - a1x\n    - a1y\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n\n---\n\n- b2\n");
    const nodes = parseBookspace(r.text).nodes.map((n) => n.type);
    expect(nodes).toEqual(["part", "entry", "entry", "separator", "entry", "part", "entry", "separator", "entry"]);
  });

  it("an entry after a separator, followed by a part", () => {
    const r = insertSeparatorBelow(BOOK, lineOf(BOOK, "t1"))!;
    expect(r.text).toContain("- t1\n\n---\n\n# B");
  });

  it("is null for a non-entry line and keeps CRLF", () => {
    expect(insertSeparatorBelow(BOOK, 0)).toBeNull();
    expect(insertSeparatorBelow(BOOK, 99)).toBeNull();
    const r = insertSeparatorBelow("- a\r\n- b\r\n", 0)!;
    expect(r.text).toBe("- a\r\n\r\n---\r\n\r\n- b\r\n");
  });

  it("never lands on line 0 of a file without frontmatter", () => {
    expect(insertSeparatorBelow("- a\n- b\n", 0)!.text.split("\n")[0]).toBe("- a");
  });
});

describe("insertPartBelow", () => {
  it("goes after the subtree; the entries that follow belong to the new part", () => {
    const r = insertPartBelow(BOOK, "New", 2)!;
    expect(r.text).toBe("# A\n\n- a1\n  - a1x\n    - a1y\n\n# New\n\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n- b2\n");
    expect(r.text.split("\n")[r.line]).toBe("# New");
    const parts = parseBookspace(r.text).nodes.filter((n) => n.type === "part");
    expect(parts.map((p) => (p as { title: string }).title)).toEqual(["A", "New", "B"]);
  });

  it("a nested entry lands after its top-level ancestor; blank title and non-entry are null", () => {
    expect(insertPartBelow(BOOK, "N", lineOf(BOOK, "a1y"))!.text).toBe(insertPartBelow(BOOK, "N", 2)!.text);
    expect(insertPartBelow(BOOK, "  ", 2)).toBeNull();
    expect(insertPartBelow(BOOK, "N", 0)).toBeNull();
  });

  it("works when a separator follows (the new part is empty) and for the last entry", () => {
    expect(insertPartBelow(BOOK, "N", lineOf(BOOK, "a2"))!.text).toContain("- a2\n\n# N\n\n---");
    expect(insertPartBelow(BOOK, "N", lineOf(BOOK, "b2"))!.text).toBe(BOOK.trimEnd() + "\n\n# N\n");
  });
});

describe("append at the end of the book", () => {
  it("adds a part or a separator after the last line, padded", () => {
    expect(appendPart("- a\n", "P")!.text).toBe("- a\n\n## P\n");
    expect(appendSeparator("- a\n")!.text).toBe("- a\n\n---\n");
  });

  it("works in an empty book (frontmatter only)", () => {
    const fm = "---\nbookspaceVersion: 1\n---\n";
    expect(appendPart(fm, "P")!.text.endsWith("# P\n")).toBe(true);
    expect(appendSeparator(fm)!.text.split("\n").filter((l) => l === "---")).toHaveLength(3);
  });
});
