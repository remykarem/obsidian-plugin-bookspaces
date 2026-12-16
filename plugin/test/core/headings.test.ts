import { describe, expect, it } from "vitest";
import { headingsByLine, nearestHeading, plainHeading } from "../../src/core/headings";
import { extractQuotes } from "../../src/core/quotes";

const at = (text: string) => headingsByLine(text.split("\n"));

describe("plainHeading", () => {
  it("strips closing hashes, links, emphasis, code and highlights", () => {
    expect(plainHeading("Title ##")).toBe("Title");
    expect(plainHeading("A [[Page|shown]] and [[Other]]")).toBe("A shown and Other");
    expect(plainHeading("A [link](http://x.y) **bold** _it_ `code` ==hi== ~~x~~")).toBe("A link bold it code hi x");
    expect(plainHeading("snake_case stays")).toBe("snake_case stays");
  });
});

describe("headingsByLine / nearestHeading", () => {
  it("is empty when there is no heading", () => {
    expect(at("a\nb\nc")).toEqual(["", "", ""]);
    expect(nearestHeading("a\nb", 1)).toBe("");
  });
  it("is the closest heading above, of any level, and the line of a heading itself", () => {
    expect(at("# One\ntext\n## Two\ntext\n### Three\ntext")).toEqual(["One", "One", "Two", "Two", "Three", "Three"]);
  });
  it("a shallower heading below replaces a deeper one", () => {
    expect(at("### Deep\nx\n# Top\ny")).toEqual(["Deep", "Deep", "Top", "Top"]);
  });
  it("a hash without a space is not a heading; an empty heading is", () => {
    expect(at("# H\n#tag line\n#")).toEqual(["H", "H", ""]);
  });
  it("ignores headings inside fenced code (backticks and tildes, until the matching fence)", () => {
    expect(at("# Real\n```\n# Fake\n```\nafter\n~~~\n# Fake2\n~~~\nlast")).toEqual(["Real", "Real", "Real", "Real", "Real", "Real", "Real", "Real", "Real"]);
    expect(at("# Real\n````\n```\n# Fake\n````\nx")[3]).toBe("Real");
  });
  it("ignores headings inside HTML and %% comments", () => {
    expect(at("# Real\n<!--\n# Fake\n-->\nx\n%%\n# Fake2\n%%\ny")).toEqual(["Real", "Real", "Real", "Real", "Real", "Real", "Real", "Real", "Real"]);
    expect(at("# Real\n<!-- # one line -->\n# Next")).toEqual(["Real", "Real", "Next"]);
  });
  it("ignores the frontmatter (a hash line there is a YAML comment)", () => {
    expect(at("---\n# yaml comment\ntitle: x\n---\n# Body\ntext")).toEqual(["", "", "", "", "Body", "Body"]);
  });
  it("an unclosed frontmatter is not frontmatter", () => {
    expect(at("---\n# H\nx")).toEqual(["", "H", "H"]);
  });
  it("handles CRLF", () => {
    expect(at("# One\r\nx\r\n")).toEqual(["One", "One", "One"]);
  });
  it("nearestHeading reads one line, and a line past the end is empty", () => {
    expect(nearestHeading("# A\nx\n## B\ny", 1)).toBe("A");
    expect(nearestHeading("# A\nx\n## B\ny", 3)).toBe("B");
    expect(nearestHeading("# A", 9)).toBe("");
  });
});

describe("Quote.heading (extractQuotes)", () => {
  it("is absent when no heading is above, so existing shapes are unchanged", () => {
    const [q] = extractQuotes("intro\n> quote");
    expect("heading" in q).toBe(false);
  });
  it("is the heading above, whatever its level", () => {
    const qs = extractQuotes("## Part\n\n> one\n\n### Sub **x**\n> two\n\n# Top\n> three");
    expect(qs.map((q) => q.heading)).toEqual(["Part", "Sub x", "Top"]);
  });
  it("ignores a heading inside a fence or the frontmatter", () => {
    const qs = extractQuotes("---\n# fm\n---\n> a\n\n# Real\n```\n# Fake\n```\n> b");
    expect(qs.map((q) => q.heading)).toEqual([undefined, "Real"]);
  });
  it("a deeper heading above a quote still counts even after a shallower one earlier", () => {
    expect(extractQuotes("# A\n## B\n> q")[0].heading).toBe("B");
  });
});
