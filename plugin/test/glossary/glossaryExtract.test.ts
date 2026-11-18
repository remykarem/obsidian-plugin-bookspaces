import { describe, expect, it } from "vitest";
import { extractTerms, SENTENCE_MAX } from "../../src/glossary/glossaryExtract";

const terms = (md: string) => extractTerms(md).map((t) => t.term);
const one = (md: string) => {
  const r = extractTerms(md);
  expect(r).toHaveLength(1);
  return r[0];
};

describe("extractTerms: basics", () => {
  it("lists a bold term with its sentence (the example from the brief)", () => {
    const t = one("A **side channel attack** is a class of attacks that measures the effects and behaviour of an execution or process.");
    expect(t.term).toBe("side channel attack");
    expect(t.sentence).toBe("A side channel attack is a class of attacks that measures the effects and behaviour of an execution or process.");
    expect(t.sentence.slice(t.hl[0], t.hl[1])).toBe("side channel attack");
  });
  it("takes only **bold**: __bold__ and single emphasis are not terms", () => {
    expect(terms("A __cipher__ and *italic* and _more_ and **hash** here.")).toEqual(["hash"]);
    expect(terms("Only __underscored__ here.")).toEqual([]);
  });
  it("keeps only the containing sentence", () => {
    const t = one("First one. The **nonce** is used once. Third one.");
    expect(t.sentence).toBe("The nonce is used once.");
  });
  it("two terms in one sentence both get it; a repeated one stays two raw results", () => {
    const r = extractTerms("Both **alpha** and **beta** matter.");
    expect(r.map((x) => x.sentence)).toEqual(["Both alpha and beta matter.", "Both alpha and beta matter."]);
    expect(r[0].sentenceStart).toBe(r[1].sentenceStart);
  });
  it("cleans links, wikilinks, emphasis and code in the sentence", () => {
    const t = one("See [the docs](http://x.io/a_b) and [[Page|alias]] and *this* with `code *x*` for **term**.");
    expect(t.sentence).toBe("See the docs and alias and this with code *x* for term.");
  });
  it("a bold link text counts, but not the url", () => {
    expect(terms("Read [**linked term**](http://a.b/__c__) now.")).toEqual(["linked term"]);
  });
  it("nested emphasis inside bold", () => {
    expect(terms("A **very *nested* term** is fine.")).toEqual(["very nested term"]);
    expect(terms("A ***bold italic*** one.")).toEqual(["bold italic"]);
  });
  it("escaped markers are not bold", () => {
    expect(terms("Not \\*\\*bold\\*\\* here.")).toEqual([]);
  });
  it("intra-word underscores are not bold", () => {
    expect(terms("snake__case__name stays.")).toEqual([]);
  });
});

describe("extractTerms: noise", () => {
  it("skips labels ending in a colon", () => {
    expect(terms("**Note:** this. And **Warning**: that. And **Real** term.")).toEqual(["Real"]);
  });
  it("skips headings (ATX and setext)", () => {
    expect(terms("# A **bold** heading\n\n## Another **one**\n\nSetext **head**\n===\n")).toEqual([]);
  });
  it("skips fenced code, inline code, tilde fences, unclosed fences", () => {
    expect(terms("```js\nconst a = '**x**';\n```\n\nok `**y**` ok\n\n~~~\n**z**\n~~~\n")).toEqual([]);
    expect(terms("```\n**unclosed**\nmore **x**")).toEqual([]);
  });
  it("skips tables", () => {
    expect(terms("| a | b |\n|---|---|\n| **x** | y |\n\nAfter **kept** table.")).toEqual(["kept"]);
  });
  it("skips inline and display math", () => {
    expect(terms("Math $a **b** c$ and **kept**.\n\n$$\n**x**\n$$\n\nAnd $$**q**$$ one.")).toEqual(["kept"]);
  });
  it("does not treat currency dollars as math", () => {
    expect(terms("It costs $5 and $10 for **gold**.")).toEqual(["gold"]);
  });
  it("skips frontmatter", () => {
    expect(terms("---\ntitle: **x**\n---\nBody **y** text.")).toEqual(["y"]);
  });
  it("includes bold that is the entire line, flagged as a lone term", () => {
    expect(terms("**Whole line**\n\n- **Item**\n\n> **Quote**\n\nPart **only**.")).toEqual(["Whole line", "Item", "Quote", "only"]);
    const lone = extractTerms("**Whole line**\n\n- **Item**.\n\nPart **only** here.").map((t) => t.lone);
    expect(lone).toEqual([true, true, false]);
  });
  it("a bold sentence that is the whole line is a lone term, headings and colon labels are not", () => {
    expect(terms("# **Heading**\n\n**Note:**\n\n**Note**: text\n\n**Kept**")).toEqual(["Kept"]);
  });
  it("skips empty, symbol-only and very long runs", () => {
    expect(terms(`A **   ** and **---** and **${"x".repeat(81)}** and **${"y".repeat(80)}** end.`)).toEqual(["y".repeat(80)]);
  });
  it("skips bold spanning lines", () => {
    expect(terms("A **spans\nlines** here.")).toEqual([]);
  });
  it("skips html comments and urls", () => {
    expect(terms("<!-- **c** -->\n\nVisit https://x.io/__a__/b for **d**.")).toEqual(["d"]);
  });
});

describe("extractTerms: sentences", () => {
  it.each([
    ["A **term**, e.g. this one, is fine. Next.", "A term, e.g. this one, is fine."],
    ["A **term**, i.e. that one, is fine. Next.", "A term, i.e. that one, is fine."],
    ["A **term** vs. another one. Next.", "A term vs. another one."],
    ["A **term**, x, etc. are fine. Next.", "A term, x, etc. are fine."],
    ["Pi is 3.14 for the **circle** ratio. Next.", "Pi is 3.14 for the circle ratio."],
    ["J. R. R. Tolkien wrote the **book** well. Next.", "J. R. R. Tolkien wrote the book well."],
    ["Is it a **term**? Yes! Next.", "Is it a term?"],
  ])("%s", (md, want) => {
    expect(extractTerms(md)[0].sentence).toBe(want);
  });
  it("etc. before a capital ends the sentence", () => {
    expect(extractTerms("Many things, etc. The **term** is here.")[0].sentence).toBe("The term is here.");
  });
  it("periods inside the bold term do not split", () => {
    expect(one("A **e.g. thing. done** is here.").sentence).toBe("A e.g. thing. done is here.");
  });
  it("list items and blockquotes are separate sentences", () => {
    const r = extractTerms("- one **alpha** item\n- two **beta** item\n\n> quoted **gamma** text\n> more text");
    expect(r.map((x) => x.sentence)).toEqual(["one alpha item", "two beta item", "quoted gamma text more text"]);
  });
  it("callout title is its own sentence", () => {
    const r = extractTerms("> [!note] The **title** here\n> body **text** there");
    expect(r.map((x) => x.sentence)).toEqual(["The title here", "body text there"]);
  });
  it("soft-wrapped lines join into one sentence", () => {
    expect(one("The **term** was\nwrapped over lines.").sentence).toBe("The term was wrapped over lines.");
  });
  it("a long sentence is trimmed around the term with ellipses", () => {
    const long = `${"word ".repeat(60)}**term** ${"tail ".repeat(60)}end.`;
    const t = one(long);
    expect(t.sentence.length).toBeLessThanOrEqual(SENTENCE_MAX + 2);
    expect(t.sentence.startsWith("…")).toBe(true);
    expect(t.sentence.endsWith("…")).toBe(true);
    expect(t.sentence.slice(t.hl[0], t.hl[1])).toBe("term");
  });
  it("trims at the start when the term is early", () => {
    const t = one(`The **term** ${"tail ".repeat(80)}end.`);
    expect(t.sentence.startsWith("…")).toBe(false);
    expect(t.sentence.endsWith("…")).toBe(true);
    expect(t.sentence.slice(t.hl[0], t.hl[1])).toBe("term");
  });
});

describe("extractTerms: offsets", () => {
  it("start/end cover the markers; line and ch point at start", () => {
    const md = "line one\nsecond **term** here\n";
    const t = one(md);
    expect(md.slice(t.start, t.end)).toBe("**term**");
    expect([t.line, t.ch]).toEqual([1, 7]);
  });
  it("offsets hold in lists, quotes and CRLF", () => {
    const md = "- a **x1** b\r\n> c **y1** d\r\n\r\nplain **z1** e\r\n";
    const r = extractTerms(md);
    expect(r.map((t) => md.slice(t.start, t.end))).toEqual(["**x1**", "**y1**", "**z1**"]);
    expect(r.map((t) => [t.line, t.ch])).toEqual([[0, 4], [1, 4], [3, 6]]);
    expect(r[0].sentence).toBe("a x1 b");
  });
  it("is unicode and emoji safe (UTF-16 columns)", () => {
    const md = "café 😀 **terme** fin.";
    const t = one(md);
    expect(md.slice(t.start, t.end)).toBe("**terme**");
    expect(t.ch).toBe(t.start);
    expect(t.sentence).toBe("café 😀 terme fin.");
  });
  it("CJK sentence terminators split without spaces", () => {
    expect(one("前。これは**用語**です。後").sentence).toBe("これは用語です。");
  });
  it("returns nothing quickly for text without bold", () => {
    expect(extractTerms("plain text. nothing here.")).toEqual([]);
    expect(extractTerms("")).toEqual([]);
  });
});

describe("extractTerms: fuzz", () => {
  const pieces = ["**", "__", "*", "_", "`", "```", "$", "$$", "|", "---", "# ", "> ", "- ", "1. ", "\n", "\n\n", "\r\n", ". ", "e.g. ", "x", "word", " ", "\\", "[", "](u)", "[[", "]]", "😀", "é", "<!--", "-->", ":", "?"];
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  it("never throws, and every result is well-formed", () => {
    const r = rng(42);
    for (let n = 0; n < 1500; n++) {
      const md = Array.from({ length: 1 + Math.floor(r() * 40) }, () => pieces[Math.floor(r() * pieces.length)]).join("");
      for (const t of extractTerms(md)) {
        const slice = md.slice(t.start, t.end);
        expect(slice).toMatch(/^\*\*[\s\S]+\*\*$/);
        expect(slice).not.toContain("\n");
        // A definition (built-in pattern matched) has an empty highlight: it does not repeat the term.
        if (t.hl[0] !== t.hl[1]) expect(t.sentence.slice(t.hl[0], t.hl[1])).toBe(t.term);
        expect(t.term.length).toBeGreaterThan(0);
        const starts = md.split("\n");
        expect(starts[t.line].slice(t.ch).startsWith(slice)).toBe(true);
      }
    }
  });
});
