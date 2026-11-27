import { describe, expect, it } from "vitest";
import { dropExcluded, frontmatterEnd, isSkipNode, mergeRanges } from "../../src/core/termSkip";

const m = (from: number, to: number) => ({ from, to, key: "k" });

describe("isSkipNode", () => {
  it("skips code, links, headings, math, comments, bold and frontmatter in lezer and Obsidian names", () => {
    for (const n of [
      "FencedCode", "InlineCode", "CodeText", "Link", "URL", "Image", "Autolink", "ATXHeading1", "SetextHeading2",
      "Comment", "CommentBlock", "StrongEmphasis", "HTMLTag", "HTMLBlock",
      "inline-code", "formatting_formatting-code_inline-code", "HyperMD-codeblock_HyperMD-codeblock-bg", "hmd-internal-link",
      "formatting_formatting-link_link", "string_url", "header_header-1", "formatting_formatting-header_formatting-header-1_header_header-1",
      "math", "formatting-math", "hmd-frontmatter", "strong", "formatting_formatting-strong_strong", "hashtag", "formatting-embed",
    ]) expect(isSkipNode(n), n).toBe(true);
  });
  it("keeps prose, emphasis, lists and quotes", () => {
    for (const n of ["Document", "Paragraph", "Emphasis", "em", "ListItem", "list-1", "quote_quote-1", "OrderedList", "Blockquote", "Text"]) {
      expect(isSkipNode(n), n).toBe(false);
    }
  });
});

describe("frontmatterEnd", () => {
  it("is the offset after the closing ---", () => {
    const t = "---\ntitle: x\n---\nBody";
    expect(t.slice(frontmatterEnd(t))).toBe("Body");
  });
  it("handles CRLF, an empty block and the closing line at the end", () => {
    const crlf = "---\r\na: 1\r\n---\r\nBody";
    expect(crlf.slice(frontmatterEnd(crlf))).toBe("Body");
    expect(frontmatterEnd("---\n---\nx")).toBeGreaterThan(0);
    expect(frontmatterEnd("---\na: 1\n---")).toBe("---\na: 1\n---".length);
  });
  it("is 0 without frontmatter, or when it is unclosed or not at the start", () => {
    expect(frontmatterEnd("Body\n---\na\n---\n")).toBe(0);
    expect(frontmatterEnd("---\na: 1\nnever closed")).toBe(0);
    expect(frontmatterEnd(" ---\na\n---")).toBe(0);
  });
});

describe("mergeRanges and dropExcluded", () => {
  it("merges overlapping and touching ranges", () => {
    expect(mergeRanges([{ from: 5, to: 8 }, { from: 0, to: 2 }, { from: 2, to: 4 }, { from: 6, to: 10 }])).toEqual([
      { from: 0, to: 4 },
      { from: 5, to: 10 },
    ]);
  });
  it("drops every match that touches an excluded range, keeps the rest in order", () => {
    const matches = [m(0, 3), m(5, 9), m(10, 12), m(20, 25)];
    expect(dropExcluded(matches, [{ from: 8, to: 11 }, { from: 22, to: 23 }])).toEqual([m(0, 3)]);
    expect(dropExcluded(matches, [{ from: 3, to: 5 }])).toEqual(matches); // adjacent is not overlapping
    expect(dropExcluded(matches, [])).toEqual(matches);
  });
});
