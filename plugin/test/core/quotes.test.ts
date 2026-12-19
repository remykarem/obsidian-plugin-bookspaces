import { describe, expect, it } from "vitest";
import { extractQuotes, filterQuotes, isLongQuote, pageQuotes, relocateQuote } from "../../src/core/quotes";

const shape = (t: string) => extractQuotes(t).map((q) => [q.comment, q.text, q.line]);

describe("extractQuotes: what is a quote", () => {
  it("a run of > lines, markers and one space stripped", () => {
    expect(shape("> one\n> two\n>three\n")).toEqual([["", "one\ntwo\nthree", 0]]);
  });
  it("a blank line between two blocks makes two quotes", () => {
    expect(shape("> a\n\n> b\n")).toEqual([["", "a", 0], ["", "b", 2]]);
  });
  it("a bare > line inside a quote stays in it as a blank line", () => {
    expect(shape("> a\n>\n> b")).toEqual([["", "a\n\nb", 0]]);
  });
  it("nested >> stays in the outer quote, with its inner marker", () => {
    expect(shape("> outer\n>> inner\n> back\n")).toEqual([["", "outer\n> inner\nback", 0]]);
    expect(shape("> > deep")).toEqual([["", "> deep", 0]]);
  });
  it("an empty quote is not a quote", () => {
    expect(shape(">\n>  \n")).toEqual([]);
  });
  it("quotes keep bold, links and wikilinks as written", () => {
    expect(shape("> **b** [x](http://y) [[Note|n]]")).toEqual([["", "**b** [x](http://y) [[Note|n]]", 0]]);
  });
  it("handles CRLF text and gives offsets of the first > to the end of the last line", () => {
    const t = "intro\r\n> a\r\n> b\r\nafter";
    const [q] = extractQuotes(t);
    expect(q.text).toBe("a\nb");
    expect(t.slice(q.start, q.end)).toBe("> a\r\n> b");
    expect(q.comment).toBe("intro");
  });
  it("offsets of an indented quote start at the marker", () => {
    const t = "- item\n  > q\n";
    const [q] = extractQuotes(t);
    expect(t.slice(q.start, q.end)).toBe("> q");
    expect(q.line).toBe(1);
  });
});

describe("extractQuotes: the comment", () => {
  it("is the paragraph touching the quote", () => {
    expect(shape("Why it matters\n> text")).toEqual([["Why it matters", "text", 1]]);
  });
  it("is the paragraph separated by exactly one blank line", () => {
    expect(shape("Why it matters\n\n> text")).toEqual([["Why it matters", "text", 2]]);
  });
  it("is blank after 2 or more blank lines", () => {
    expect(shape("Why\n\n\n> text")[0][0]).toBe("");
  });
  it("is blank for a quote that is the first thing in the page", () => {
    expect(shape("> text")[0][0]).toBe("");
  });
  it("takes the whole contiguous paragraph", () => {
    expect(shape("# Title\n\nline one\nline two\nline three\n\n> q")[0][0]).toBe("line one line two line three");
  });
  it("stops a paragraph at a heading above it", () => {
    expect(shape("# Head\nsome text\n> q")[0][0]).toBe("some text");
  });
  it("is blank when a heading is directly above, touching or after a blank line", () => {
    expect(shape("## Head\n> q")[0][0]).toBe("");
    expect(shape("## Head\n\n> q")[0][0]).toBe("");
    expect(shape("# \n> q")[0][0]).toBe("");
  });
  it("a # without a space is plain text, not a heading", () => {
    expect(shape("#tag here\n> q")[0][0]).toBe("#tag here");
  });
  it("is blank when the thing above is itself a quote", () => {
    expect(shape("> a\n\n> b").map((x) => x[0])).toEqual(["", ""]);
    expect(shape("> a\n\ntext\n> b").map((x) => x[0])).toEqual(["", "text"]);
  });
  it("is blank under a list item, a rule, a fence or a table-free non-paragraph", () => {
    expect(shape("- item\n> q")[0][0]).toBe("");
    expect(shape("1. item\n\n> q")[0][0]).toBe("");
    expect(shape("text\n---\n> q")[0][0]).toBe("");
    expect(shape("```\ncode\n```\n> q")[0][0]).toBe("");
    expect(shape("```\ncode\n```\n\n> q")[0][0]).toBe("");
  });
  it("a paragraph stops above a list item", () => {
    expect(shape("- item\nlazy line\n> q")[0][0]).toBe("lazy line");
  });
  it("is blank when the quote follows the frontmatter directly", () => {
    expect(shape("---\ntitle: x\n---\n> q")[0][0]).toBe("");
  });
  it("each of two quotes gets its own comment", () => {
    expect(shape("A\n> one\n\nB\n> two")).toEqual([["A", "one", 1], ["B", "two", 4]]);
  });
});

describe("extractQuotes: what is left out", () => {
  it("callouts, also foldable ones, and what is in them", () => {
    expect(shape("> [!note]\n> body\n")).toEqual([]);
    expect(shape("> [!tip]- Title\n> body\n")).toEqual([]);
    expect(shape("> [!faq]+ Title\n> body\n>> nested quote\n")).toEqual([]);
    expect(shape(">[!warning] x\n> body")).toEqual([]);
    expect(shape("note\n> [!NOTE]\n> a\n\n> real")).toEqual([["", "real", 4]]);
  });
  it("a quote that merely mentions [! later is still a quote", () => {
    expect(shape("> hello [!note]")).toEqual([["", "hello [!note]", 0]]);
  });
  it("> inside fenced code (backticks or tildes, any length)", () => {
    expect(shape("```\n> a\n```\n")).toEqual([]);
    expect(shape("~~~md\n> a\n~~~\n")).toEqual([]);
    expect(shape("````\n```\n> a\n```\n````\n> real")).toEqual([["", "real", 5]]);
    expect(shape("```\n> a\n~~~\n> still code\n```\n> out")).toEqual([["", "out", 5]]);
  });
  it("an unclosed fence hides the rest of the page", () => {
    expect(shape("```\n> a\n> b")).toEqual([]);
  });
  it("the frontmatter, but not an unclosed --- line", () => {
    expect(shape("---\nnote: >\n> not a quote\n---\n> q")).toEqual([["", "q", 4]]);
    expect(shape("---\n> q\n")).toEqual([["", "q", 1]]);
  });
});

describe("extractQuotes: lists", () => {
  it("counts a quote under a bullet and strips the indent", () => {
    expect(shape("- item\n  > quoted\n  > more\n")).toEqual([["", "quoted\nmore", 1]]);
    expect(shape("1. one\n\n   > under number")).toEqual([["", "under number", 2]]);
  });
  it("skips a callout under a bullet", () => {
    expect(shape("- item\n  > [!note]\n  > x")).toEqual([]);
  });
});

describe("helpers", () => {
  const page = { path: "A/x.md", title: "Page", crumbs: ["Part", "Parent"] };
  it("pageQuotes builds the Part › Parent › Page source line", () => {
    const [q] = pageQuotes(page, extractQuotes("c\n> q"));
    expect(q).toMatchObject({ path: "A/x.md", source: "Part › Parent › Page", comment: "c", text: "q" });
    expect(pageQuotes({ ...page, crumbs: [] }, extractQuotes("> q"))[0].source).toBe("Page");
  });
  it("filterQuotes matches comment, text and source, case-insensitively", () => {
    const items = pageQuotes(page, extractQuotes("Alpha comment\n> beta TEXT\n\n\n> gamma"));
    expect(filterQuotes(items, "")).toHaveLength(2);
    expect(filterQuotes(items, "  ")).toHaveLength(2);
    expect(filterQuotes(items, "ALPHA")).toHaveLength(1);
    expect(filterQuotes(items, "text")).toHaveLength(1);
    expect(filterQuotes(items, "parent")).toHaveLength(2);
    expect(filterQuotes(items, "zzz")).toEqual([]);
  });
  it("isLongQuote: more than four lines or very long", () => {
    expect(isLongQuote("a\nb\nc\nd")).toBe(false);
    expect(isLongQuote("a\nb\nc\nd\ne")).toBe(true);
    expect(isLongQuote("x".repeat(281))).toBe(true);
    expect(isLongQuote("x".repeat(280))).toBe(false);
  });
  it("relocateQuote finds the same text nearest its old line, or null", () => {
    const t = "> same\n\ntext\n\n> other\n\n> same\n";
    expect(relocateQuote(t, { text: "same", line: 5 })!.line).toBe(6);
    expect(relocateQuote(t, { text: "same", line: 1 })!.line).toBe(0);
    expect(relocateQuote(t, { text: "gone", line: 0 })).toBeNull();
  });
});

describe("extractQuotes: a quote with no comment takes the comment of the quote above", () => {
  const c = (t: string) => extractQuotes(t).map((q) => q.comment);
  it("takes it from the quote above, with its tags", () => {
    const qs = extractQuotes("Why. #tag\n\n> A\n\n> B\n");
    expect(qs.map((q) => q.comment)).toEqual(["Why. #tag", "Why. #tag"]);
    expect(qs[1].tags).toEqual(["tag"]);
  });
  it("chains back through several quotes", () => {
    expect(c("Why.\n\n> A\n\n> B\n\n> C\n")).toEqual(["Why.", "Why.", "Why."]);
  });
  it("keeps a comment of its own", () => {
    expect(c("One.\n\n> A\n\n> B\n\nTwo.\n\n> C\n\n> D\n")).toEqual(["One.", "One.", "Two.", "Two."]);
  });
  it("does not reach across text, a heading or a gap", () => {
    expect(c("Why.\n\n> A\n\n# H\n\n> B\n")).toEqual(["Why.", ""]);
    expect(c("Why.\n\n> A\n\n\n> B\n")).toEqual(["Why.", ""]);
    expect(c("> A\n\n> B\n")).toEqual(["", ""]);
  });
  it("looks back at most 10 quotes", () => {
    const text = "Why.\n\n" + Array.from({ length: 13 }, (_, i) => `> q${i}`).join("\n\n") + "\n";
    const got = c(text);
    expect(got.slice(0, 11)).toEqual(Array(11).fill("Why."));
    expect(got.slice(11)).toEqual(["", ""]);
  });
});
