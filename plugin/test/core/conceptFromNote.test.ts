import { describe, expect, it } from "vitest";
import { conceptFromNote } from "../../src/core/conceptFromNote";
import { formatConcept, parseConcepts } from "../../src/core/concepts";

const run = (t: string, base = "File") => conceptFromNote(t, base);

describe("conceptFromNote: term", () => {
  it("is the first H1", () => expect(run("# Entropy\n\nA measure.").term).toBe("Entropy"));
  it("is the file name when there is no H1", () => expect(run("Just text.", "My Note").term).toBe("My Note"));
  it("ignores frontmatter, and an H1 that is not first", () => {
    expect(run("---\ntitle: x\n# not here\n---\n\nIntro line\n\n# Real\n\nbody").term).toBe("Real");
  });
  it("ignores # lines in a fence", () => {
    expect(run("```\n# not a heading\n```\n\n# Actual\n").term).toBe("Actual");
    expect(run("```md\n# nope\n```\n\ntext", "Base").term).toBe("Base");
  });
  it("ignores H2 and a # without a space, strips closing #s", () => {
    expect(run("## Two\n\n#tag\n", "B").term).toBe("B");
    expect(run("# Title ##\n").term).toBe("Title");
  });
  it("renders wikilinks and drops formatting", () => {
    expect(run("# [[a|b]] and [[c]] **bold** *it* _u_ `k`\n").term).toBe("b and c bold it u k");
  });
  it("an empty H1 falls back to the file name", () => expect(run("# \n\ntext", "Fallback").term).toBe("Fallback"));
});

describe("conceptFromNote: definition", () => {
  it("is the first paragraph, joined on one line, markdown kept", () => {
    expect(run("# T\n\nA **bold** idea\nwith [[link|alias]]\n  on three lines.\n\nSecond.").definition).toBe("A **bold** idea with [[link|alias]] on three lines.");
  });
  it("skips frontmatter, other headings and blank lines", () => {
    expect(run("---\na: b\n---\n# T\n\n## Sub\n\nThe text.").definition).toBe("The text.");
  });
  it("skips callouts and blockquotes", () => {
    expect(run("# T\n\n> [!note] hi\n> more\n\n> quote\n\nReal one.").definition).toBe("Real one.");
    expect(run("# T\n> [!tip]\n> lazy\ncontinued\n\nReal.").definition).toBe("Real.");
  });
  it("skips lists, including indented item paragraphs", () => {
    expect(run("# T\n\n- one\n- two\n  cont\n\n  indented para\n\n1. n\n\nReal.").definition).toBe("Real.");
  });
  it("skips code fences, math, tables, images, rules and comments", () => {
    const t = "# T\n\n```js\ncode line\n```\n\n$$\nx = 1\n$$\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![[pic.png]]\n![alt](x.png)\n\n---\n\n<!-- a\nmulti -->\n\n%% x\n\nFinally.";
    expect(run(t.replace("%% x\n\n", "")).definition).toBe("Finally.");
  });
  it("a table without leading pipe is skipped", () => {
    expect(run("# T\n\na | b\n--|--\n1 | 2\n\nAfter.").definition).toBe("After.");
  });
  it("ends at the next block: a heading or list right after the paragraph", () => {
    expect(run("# T\n\nLine one\nline two\n- item").definition).toBe("Line one line two");
    expect(run("# T\n\nLine\n## H\nmore").definition).toBe("Line");
  });
  it("is empty when there is no paragraph", () => {
    expect(run("# T\n\n- a\n").definition).toBe("");
    expect(run("# T\n").definition).toBe("");
    expect(run("").definition).toBe("");
  });
  it("without an H1 the paragraph is the first plain one after frontmatter", () => {
    expect(run("---\nx: 1\n---\nPlain start\n\n# Late", "N")).toEqual({ term: "Late", definition: "Plain start" });
    expect(run("Plain start", "N")).toEqual({ term: "N", definition: "Plain start" });
  });
  it("handles CRLF", () => {
    expect(run("# T\r\n\r\nOne\r\ntwo\r\n")).toEqual({ term: "T", definition: "One two" });
  });
});

describe("a definition round-trips through the concepts file", () => {
  it.each([["  spaced  "], ["with an em dash — inside"], ["— starts with a dash"], ["ends with dash —"]])("%j", (d) => {
    const [c] = parseConcepts(formatConcept("Term", d));
    expect(c.term).toBe("Term");
    expect(c.definition).toBe(d.trim());
  });
});
