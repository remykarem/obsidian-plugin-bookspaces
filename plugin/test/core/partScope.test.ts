// A part owns its heading and entries up to the first `---` or the next part (SPEC.md section 3).
import { describe, expect, it } from "vitest";
import {
  addEntry, indent, insertEntryAt, insertSeparator, moveDown, moveEntryTo, moveUp, outdent, placeEntry, removeStructural,
} from "../../src/edits/edits";
import { lastEntryOfPart } from "../../src/edits/moveTargets";
import { planNewPage } from "../../src/bookCreation/newPage";
import { parseBookspace, type Entry } from "../../src/core/parser";
import { partScopeEnd } from "../../src/core/partScope";
import { findPart } from "../../src/edits/editOps/locate";

//            0     1    2    3      4    5     6    7     8    9   10
const TEXT = "# A\n- a1\n- a2\n\n---\n\n- top1\n- top2\n\n# B\n- b1\n";
const nodes = () => parseBookspace(TEXT).nodes;

describe("part scope", () => {
  it("partScopeEnd stops at a separator or the next part", () => {
    const ns = parseBookspace("# A\n- a\n---\n- t\n# B\n# C\n- c\n").nodes;
    expect(partScopeEnd(ns, 0)).toBe(2); // A owns a only
    expect(partScopeEnd(ns, 4)).toBe(5); // back to back: B owns nothing
    expect(partScopeEnd(ns, 5)).toBe(7); // C runs to the end
  });
  it("findPart group is only the entries before the separator", () => {
    expect(findPart(nodes(), 0)!.group.map((e) => e.title)).toEqual(["a1", "a2"]);
  });
  it("lastEntryOfPart ignores entries after a separator", () => {
    expect(lastEntryOfPart(TEXT, 0)!.title).toBe("a2");
    expect(lastEntryOfPart("# A\n---\n- t\n", 0)).toBeNull();
    expect(lastEntryOfPart("# A\n- a1\n# B\n- b1\n", 0)!.title).toBe("a1");
  });
});

describe("indent and move boundaries", () => {
  it("an entry after a separator cannot be indented, moved up or outdented into the part above", () => {
    expect(indent(TEXT, 6)).toBeNull(); // top1 has no previous sibling (a2 is behind the `---`)
    expect(moveUp(TEXT, 6)).toBeNull();
    expect(outdent(TEXT, 6)).toBeNull();
    expect(moveDown(TEXT, 2)).toBeNull(); // a2 is last in A: cannot swap with top1
  });
  it("entries in the same section still indent and move", () => {
    expect(indent(TEXT, 7)!.text).toBe("# A\n- a1\n- a2\n\n---\n\n- top1\n  - top2\n\n# B\n- b1\n");
    expect(moveUp(TEXT, 7)).not.toBeNull();
  });
});

describe("drop zones and add", () => {
  it("dropping onto a part makes the entry its first entry (inside the scope)", () => {
    const r = moveEntryTo(TEXT, 6, { where: "child", line: 0 })!;
    expect(r.text.split("\n").slice(0, 4)).toEqual(["# A", "- top1", "- a1", "- a2"]);
  });
  it("after the last entry of a part lands before the separator, still in the part", () => {
    const r = moveEntryTo(TEXT, 6, { where: "after", line: 2 })!;
    const ns = parseBookspace(r.text).nodes;
    expect(findPart(ns, 0)!.group.map((e) => e.title)).toEqual(["a1", "a2", "top1"]);
  });
  it("before the first entry after a separator keeps it top level", () => {
    const r = moveEntryTo(TEXT, 10, { where: "before", line: 6 })!;
    const ns = parseBookspace(r.text).nodes;
    expect(findPart(ns, 0)!.group.map((e) => e.title)).toEqual(["a1", "a2"]);
    expect(r.text).toContain("---\n\n- b1\n- top1");
  });
  it("inserting a page onto a part, and 'add entry' on a part, go to its own scope", () => {
    expect(insertEntryAt(TEXT, "", "n", { where: "child", line: 0 })!.text.startsWith("# A\n- n\n- a1")).toBe(true);
    expect(addEntry(TEXT, "n", 0, "child")!.text.startsWith("# A\n- n\n- a1")).toBe(true);
    expect(placeEntry(TEXT, "", "n", 0, "last")!.text).toContain("- a2\n- n\n\n---");
  });
  it("an empty part followed by a separator receives the entry right after its heading", () => {
    expect(addEntry("# A\n---\n- t\n", "n", 0, "child")!.text).toBe("# A\n\n- n\n\n---\n- t\n");
  });
});

describe("separators split and merge parts", () => {
  it("inserting a separator inside a part makes the later entries leave it", () => {
    const t = "# A\n- a1\n- a2\n- a3\n";
    const r = insertSeparator(t, 2)!;
    expect(r.text).toBe("# A\n- a1\n\n---\n\n- a2\n- a3\n");
    expect(findPart(parseBookspace(r.text).nodes, 0)!.group.map((e) => e.title)).toEqual(["a1"]);
  });
  it("removing the separator merges the following entries back into the part", () => {
    const sep = TEXT.split("\n").indexOf("---");
    const r = removeStructural(TEXT, sep)!;
    expect(r.text).toBe("# A\n- a1\n- a2\n\n- top1\n- top2\n\n# B\n- b1\n");
    expect(findPart(parseBookspace(r.text).nodes, 0)!.group.map((e: Entry) => e.title)).toEqual(["a1", "a2", "top1", "top2"]);
  });
});

describe("new page folder resets at a separator", () => {
  const src = "# Part One\n- a\n---\n- top\n# Two\n- b\n";
  const folderOf = (title: string) => {
    const ns = parseBookspace(src).nodes;
    const line = (ns.flatMap((n) => (n.type === "entry" ? [n] : [])).find((e) => e.title === title) as Entry).line;
    return planNewPage({ nodes: ns, line, bookRoot: "book", mode: "parent", resolvedPath: () => null, exists: () => false })!.folder;
  };
  it("an entry in a part is filed in the part folder", () => {
    expect(folderOf("a")).toBe("book/Part One");
    expect(folderOf("b")).toBe("book/Two");
  });
  it("an entry after a separator is filed in the book root", () => {
    expect(folderOf("top")).toBe("book");
  });
});
