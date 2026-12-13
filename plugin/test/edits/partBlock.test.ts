import { describe, expect, it } from "vitest";
import { partBlock } from "../../src/core/movePart";
import { appendPartBlock, removePartBlock } from "../../src/edits/editOps/partBlock";

const block = ["## New", "", "- [[x]]", "  - child"];

describe("appendPartBlock", () => {
  it("adds the block at the end after one blank line, ending with one newline", () => {
    expect(appendPartBlock("---\nbookspaceVersion: 1\n---\n\n## A\n\n- a\n\n\n", block)!.text).toBe(
      "---\nbookspaceVersion: 1\n---\n\n## A\n\n- a\n\n## New\n\n- [[x]]\n  - child\n",
    );
  });
  it("works on a book with no text after the frontmatter, and on an empty file", () => {
    expect(appendPartBlock("---\nbookspaceVersion: 1\n---\n", block)!.text).toBe("---\nbookspaceVersion: 1\n---\n\n## New\n\n- [[x]]\n  - child\n");
    expect(appendPartBlock("", block)!.text).toBe("## New\n\n- [[x]]\n  - child\n");
  });
  it("uses the target's own heading mark", () => {
    expect(appendPartBlock("# A\n\n- a\n", block)!.text).toContain("\n# New\n");
    expect(appendPartBlock("## A\n\n- a\n", ["# New", "- x"])!.text).toContain("\n## New\n");
  });
  it("keeps CRLF line endings", () => {
    const t = appendPartBlock("## A\r\n\r\n- a\r\n", block)!.text;
    expect(t).toBe("## A\r\n\r\n- a\r\n\r\n## New\r\n\r\n- [[x]]\r\n  - child\r\n");
    expect(t.replace(/\r\n/g, "")).not.toMatch(/\n|\r/);
  });
  it("goes after a trailing separator and after a book that has pages before any Part", () => {
    expect(appendPartBlock("- a\n\n---\n", block)!.text).toBe("- a\n\n---\n\n## New\n\n- [[x]]\n  - child\n");
  });
  it("is null for an empty block", () => {
    expect(appendPartBlock("## A\n", [])).toBeNull();
  });
});

describe("removePartBlock", () => {
  const rm = (text: string, line: number) => removePartBlock(text, line, partBlock(text, line)!.lines)?.text;
  it("removes a middle Part with one of its two blank gaps", () => {
    expect(rm("## A\n\n- a\n\n## B\n\n- b\n\n## C\n\n- c\n", 4)).toBe("## A\n\n- a\n\n## C\n\n- c\n");
  });
  it("removes the last Part and leaves the file ending in one newline", () => {
    expect(rm("## A\n\n- a\n\n## B\n\n- b\n", 4)).toBe("## A\n\n- a\n");
  });
  it("removes the first Part without leaving a blank first line", () => {
    expect(rm("## A\n\n- a\n\n## B\n\n- b\n", 0)).toBe("## B\n\n- b\n");
    expect(rm("---\nbookspaceVersion: 1\n---\n\n## A\n\n- a\n\n## B\n\n- b\n", 4)).toBe("---\nbookspaceVersion: 1\n---\n\n## B\n\n- b\n");
  });
  it("stops at a separator: the pages after it stay", () => {
    expect(rm("## X\n\n- x\n\n## A\n\n- a\n\n---\n\n- top\n", 4)).toBe("## X\n\n- x\n\n---\n\n- top\n");
  });
  it("keeps CRLF", () => {
    expect(rm("## A\r\n\r\n- a\r\n\r\n## B\r\n\r\n- b\r\n", 0)).toBe("## B\r\n\r\n- b\r\n");
  });
  it("refuses when the block is not what was expected, or there is no Part there", () => {
    const text = "## A\n\n- a\n";
    expect(removePartBlock(text, 0, ["## A", "", "- changed"])).toBeNull();
    expect(removePartBlock(text, 2, ["- a"])).toBeNull();
  });
  it("refuses when a `---` would become line 0 of a file with no frontmatter", () => {
    const text = "## A\n- a\n---\n- top\n";
    expect(removePartBlock(text, 0, ["## A", "- a"])).toBeNull();
  });
});
