import { describe, expect, it } from "vitest";
import {
  addEntry,
  addEntryBelowSeparator,
  insertPartBelowPart,
  insertPartBelowSeparator,
  insertSeparatorBelowPart,
} from "../../src/edits/edits";
import { parseBookspace } from "../../src/core/parser";

const lineOf = (t: string, needle: string) => t.split("\n").findIndex((l) => l === needle);
const types = (t: string) => parseBookspace(t).nodes.map((n) => n.type);

// A part with items then a separator, a part followed by a part, an empty part, and a last part.
const BOOK = "# A\n\n- a1\n  - a1x\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n\n# C\n\n# D\n\n- d1\n";

describe("insert at the start of a part (addEntry on a part heading)", () => {
  it("goes first, before the existing first item, in that item's bullet", () => {
    const r = addEntry(BOOK, "New", lineOf(BOOK, "# A"), "child")!;
    expect(r.text).toBe("# A\n\n- New\n- a1\n  - a1x\n- a2\n\n---\n\n- t1\n\n# B\n\n- b1\n\n# C\n\n# D\n\n- d1\n");
    expect(r.text.split("\n")[r.line]).toBe("- New");
  });

  it("an empty part gets it as its first item", () => {
    const r = addEntry(BOOK, "New", lineOf(BOOK, "# C"), "child")!;
    expect(r.text).toContain("# C\n\n- New\n\n# D");
  });

  it("the last part", () => {
    expect(addEntry(BOOK, "New", lineOf(BOOK, "# D"), "child")!.text).toContain("# D\n\n- New\n- d1\n");
  });
});

describe("insertSeparatorBelowPart", () => {
  it("goes after the part's last item, before the next part", () => {
    const r = insertSeparatorBelowPart(BOOK, lineOf(BOOK, "# B"))!;
    expect(r.text).toContain("- b1\n\n---\n\n# C");
    expect(r.text.split("\n")[r.line]).toBe("---");
  });

  it("is null when a `---` already follows the part (never two in a row)", () => {
    expect(insertSeparatorBelowPart(BOOK, lineOf(BOOK, "# A"))).toBeNull();
  });

  it("an empty part: the separator lands right after the heading, before the next part", () => {
    const r = insertSeparatorBelowPart(BOOK, lineOf(BOOK, "# C"))!;
    expect(r.text).toContain("# C\n\n---\n\n# D");
  });

  it("the last part: at the end of the book", () => {
    const r = insertSeparatorBelowPart(BOOK, lineOf(BOOK, "# D"))!;
    expect(r.text).toBe(BOOK.trimEnd() + "\n\n---\n");
    expect(types(r.text).slice(-1)).toEqual(["separator"]);
  });

  it("is null for a line that is not a part", () => {
    expect(insertSeparatorBelowPart(BOOK, lineOf(BOOK, "- a1"))).toBeNull();
    expect(insertSeparatorBelowPart(BOOK, lineOf(BOOK, "---"))).toBeNull();
  });
});

describe("insertPartBelowPart", () => {
  it("after the whole part, before a following separator", () => {
    const r = insertPartBelowPart(BOOK, "Mid", lineOf(BOOK, "# A"))!;
    expect(r.text).toContain("- a2\n\n# Mid\n\n---\n\n- t1");
    expect(r.text.split("\n")[r.line]).toBe("# Mid");
  });

  it("after the whole part, before the next part", () => {
    expect(insertPartBelowPart(BOOK, "Mid", lineOf(BOOK, "# B"))!.text).toContain("- b1\n\n# Mid\n\n# C");
  });

  it("the last part: at the end", () => {
    expect(insertPartBelowPart(BOOK, "Mid", lineOf(BOOK, "# D"))!.text).toBe(BOOK.trimEnd() + "\n\n# Mid\n");
  });

  it("is null for a blank title or a line that is not a part", () => {
    expect(insertPartBelowPart(BOOK, "  ", lineOf(BOOK, "# A"))).toBeNull();
    expect(insertPartBelowPart(BOOK, "Mid", lineOf(BOOK, "- a1"))).toBeNull();
  });
});

describe("after a separator", () => {
  const sep = lineOf(BOOK, "---");

  it("a stub is the first item of the section that follows", () => {
    const r = addEntryBelowSeparator(BOOK, "New", sep)!;
    expect(r.text).toContain("---\n\n- New\n- t1\n\n# B");
    expect(r.text.split("\n")[r.line]).toBe("- New");
  });

  it("a part goes right after the separator", () => {
    const r = insertPartBelowSeparator(BOOK, "Mid", sep)!;
    expect(r.text).toContain("---\n\n# Mid\n\n- t1\n\n# B");
    expect(types(r.text)).toEqual(["part", "entry", "entry", "separator", "part", "entry", "part", "entry", "part", "part", "entry"]);
  });

  it("a separator at the start of the book (after frontmatter)", () => {
    const t = "---\nbookspaceVersion: 1\n---\n\n---\n\n- a\n";
    const line = t.split("\n").lastIndexOf("---");
    expect(addEntryBelowSeparator(t, "N", line)!.text).toBe("---\nbookspaceVersion: 1\n---\n\n---\n\n- N\n- a\n");
  });

  it("a separator at the end of the book: the stub follows it, with its own bullet style", () => {
    const t = "* a\n\n---\n";
    expect(addEntryBelowSeparator(t, "N", 2)!.text).toBe("* a\n\n---\n\n* N\n");
    expect(insertPartBelowSeparator(t, "P", 2)!.text).toBe("* a\n\n---\n\n## P\n");
  });

  it("a separator followed by a part: the stub goes between them", () => {
    const t = "- a\n\n---\n\n# P\n\n- p1\n";
    expect(addEntryBelowSeparator(t, "N", 2)!.text).toBe("- a\n\n---\n\n- N\n\n# P\n\n- p1\n");
  });

  it("nested items of the next section keep their own indent (the stub is top level)", () => {
    const t = "- a\n\n---\n\n- t\n  - t1\n";
    expect(addEntryBelowSeparator(t, "N", 2)!.text).toBe("- a\n\n---\n\n- N\n- t\n  - t1\n");
  });

  it("is null for a blank title or a line that is not a separator", () => {
    expect(addEntryBelowSeparator(BOOK, " ", sep)).toBeNull();
    expect(addEntryBelowSeparator(BOOK, "N", lineOf(BOOK, "# A"))).toBeNull();
    expect(insertPartBelowSeparator(BOOK, "P", lineOf(BOOK, "- a1"))).toBeNull();
  });
});

describe("CRLF and a part inside numbering", () => {
  const CRLF = "# A\r\n\r\n- a1\r\n\r\n---\r\n\r\n- t1\r\n\r\n# B\r\n\r\n- b1\r\n";

  it("keeps CRLF in every new position", () => {
    for (const r of [
      addEntry(CRLF, "N", 0, "child"),
      insertSeparatorBelowPart(CRLF, 8),
      insertPartBelowPart(CRLF, "P", 0),
      insertPartBelowSeparator(CRLF, "P", 4),
      addEntryBelowSeparator(CRLF, "N", 4),
    ]) {
      expect(r).not.toBeNull();
      expect(r!.text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    }
  });

  it("a part among numbered parts takes the new part right after its scope", () => {
    const t = "# One\n\n- a\n\n# Two\n\n- b\n\n# Three\n\n- c\n";
    expect(insertPartBelowPart(t, "Mid", 4)!.text).toBe("# One\n\n- a\n\n# Two\n\n- b\n\n# Mid\n\n# Three\n\n- c\n");
  });
});
