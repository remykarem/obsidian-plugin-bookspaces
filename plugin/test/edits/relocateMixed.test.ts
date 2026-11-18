import { describe, expect, it } from "vitest";
import { moveEntryTo } from "../../src/edits/edits";
import { parseBookspace, type Entry } from "../../src/core/parser";

const shape = (text: string) => {
  const out: string[] = [];
  const visit = (e: Entry, d: number) => {
    out.push(`${"  ".repeat(d)}${e.title}`);
    e.children.forEach((c) => visit(c, d + 1));
  };
  parseBookspace(text).nodes.forEach((n) => n.type === "entry" && visit(n, 0));
  return out;
};

describe("mixed tab/space indents keep their nesting when a block is moved (reviewer finding)", () => {
  it("a tab-indented child follows its parent to a space-indented level", () => {
    const text = "- x\n  - y\n    - z\n- a\n\t- b\n";
    const r = moveEntryTo(text, 3, { where: "child", line: 1 })!;
    expect(shape(r.text)).toEqual(["x", "  y", "    z", "    a", "      b"]);
  });

  it("a space-indented child follows a tab-indented parent", () => {
    const text = "- x\n\t- y\n- a\n  - b\n    - c\n";
    const r = moveEntryTo(text, 2, { where: "child", line: 1 })!;
    expect(shape(r.text)).toEqual(["x", "  y", "    a", "      b", "        c"]);
  });

  it("moving out to the top level keeps mixed-indent children nested", () => {
    const text = "- x\n  - a\n\t- b\n  \t- c\n- k\n";
    const r = moveEntryTo(text, 1, { where: "after", line: 4 })!;
    // `b` (tab, width 4) and `c` (2 spaces + tab, width 6) were deeper than `a` (width 2)
    expect(shape(r.text)).toEqual(["x", "k", "a", "  b", "    c"]);
  });
});
