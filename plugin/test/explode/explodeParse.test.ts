import { describe, expect, it } from "vitest";
import { cleanHeading, findHeadings, offeredLevels, parseNote, splitAt } from "../../src/explode/explodeParse";

const heads = (text: string) => findHeadings(text.split("\n")).map((h) => `${h.level}:${h.title}`);

describe("findHeadings", () => {
  it("reads ATX headings, closing hashes, up to 3 leading spaces", () => {
    expect(heads("# A\n## B ##\n   ### C\n#### D #")).toEqual(["1:A", "2:B", "3:C", "4:D"]);
  });
  it("rejects 4 spaces, a missing space, 7 hashes and setext underlines", () => {
    expect(heads("    # code\n#nospace\n####### seven\nTitle\n=====\nTitle\n-----")).toEqual([]);
  });
  it("accepts an empty heading", () => {
    expect(heads("#\n## ##")).toEqual(["1:", "2:"]);
  });
  it("ignores headings in ``` and ~~~ fences, honouring fence length and kind", () => {
    expect(heads("```\n# x\n```\n# a\n~~~~\n# y\n~~~\n# still y\n~~~~\n# b\n````\n```\n# z\n````\n# c")).toEqual(["1:a", "1:b", "1:c"]);
  });
  it("ignores headings in $$ blocks and HTML comments", () => {
    expect(heads("$$\n# m\n$$\n# a\n$$ x $$\n# b\n<!--\n# hidden\n-->\n# c\n<!-- one --> \n# d")).toEqual(["1:a", "1:b", "1:c", "1:d"]);
  });
  it("cleans titles to plain text", () => {
    expect(heads("# **Bold** and `code` [[Page|Alias]] [text](http://x) ![img](a.png) <b>tag</b>")).toEqual(["1:Bold and code Alias text img tag"]);
  });
});

describe("cleanHeading", () => {
  it("keeps snake_case and removes markers and escapes", () => {
    expect(cleanHeading("my_var_name")).toBe("my_var_name");
    expect(cleanHeading("*em* _em2_ ~~del~~ ==mark==")).toBe("em em2 del mark");
    expect(cleanHeading("\\# not a tag")).toBe("# not a tag");
    expect(cleanHeading("[[Note#Section]]")).toBe("Note Section");
  });
});

describe("parseNote", () => {
  it("drops frontmatter and handles CRLF", () => {
    const n = parseNote("---\r\ntitle: x\r\n# fake\r\n---\r\n# Real\r\ntext\r\n");
    expect(n.lines).toEqual(["# Real", "text", ""]);
    expect(n.headings.map((h) => h.title)).toEqual(["Real"]);
  });
  it("keeps an unterminated frontmatter block as text", () => {
    expect(parseNote("---\n# A").headings).toHaveLength(1);
  });
});

describe("offeredLevels", () => {
  const lv = (t: string) => offeredLevels(parseNote(t));
  it("offers the deeper levels that exist", () => {
    expect(lv("# A\n## B\n#### C")).toEqual({ part: 1, levels: [2, 4] });
    expect(lv("## A\n### B\n#### C")).toEqual({ part: 2, levels: [3, 4] });
  });
  it("refuses notes with no headings or a single level", () => {
    expect(lv("just text")).toBeNull();
    expect(lv("# A\n# B\ntext")).toBeNull();
    expect(lv("```\n# a\n## b\n```")).toBeNull();
  });
});

describe("splitAt", () => {
  it("gives the preamble and each section's trimmed text, keeping deeper headings", () => {
    const n = parseNote("pre\n\n# A\n\ntext\n### deep\nmore\n\n## B\n\n\nb\n");
    const s = splitAt(n, 2);
    expect(s.preamble).toEqual(["pre"]);
    expect(s.sections.map((x) => x.content)).toEqual([["text", "### deep", "more"], ["b"]]);
    expect(splitAt(n, 1).sections).toHaveLength(1);
  });
});
