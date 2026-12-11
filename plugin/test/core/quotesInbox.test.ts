import { describe, expect, it } from "vitest";
import { isBookFile, QUOTES_NAME } from "../../src/core/manifestName";
import { tagsOf, cleanTag } from "../../src/core/quoteTags";
import { extractQuotes, filterQuotes, splitReference } from "../../src/core/quotes";
import { appendQuote, formatQuote, parseInbox, removeQuote, replaceQuote } from "../../src/core/quotesInbox";

describe("book file", () => {
  it("the inbox is a book file", () => {
    expect(QUOTES_NAME).toBe("BOOKSPACE_QUOTES.md");
    expect(isBookFile(QUOTES_NAME)).toBe(true);
    expect(isBookFile("Quotes.md")).toBe(false);
  });
});

describe("tagsOf", () => {
  it("finds plain and nested tags, keeps case, de-dupes case-insensitively", () => {
    expect(tagsOf("Nice. #one #Two #cat/sub #ONE")).toEqual(["one", "Two", "cat/sub"]);
  });
  it("ignores code, headings markers, pure numbers and glued hashes", () => {
    expect(tagsOf("# Heading")).toEqual([]);
    expect(tagsOf("see `#code` and #12 and a#b and &#39; and ##x")).toEqual([]);
    expect(tagsOf("#2024q1 #a/ #/b")).toEqual(["2024q1"]);
  });
  it("cleanTag", () => {
    expect(cleanTag(" #ok/x ")).toBe("ok/x");
    expect(cleanTag("a b")).toBeNull();
    expect(cleanTag("123")).toBeNull();
    expect(cleanTag("")).toBeNull();
  });
});

describe("splitReference", () => {
  it("takes only the last one-line paragraph that starts with an em dash and a space", () => {
    expect(splitReference("a\nb\n\n— Surah 2:255")).toEqual({ text: "a\nb", reference: "Surah 2:255" });
    expect(splitReference("a\n\n— x\n\nb")).toEqual({ text: "a\n\n— x\n\nb" });
    expect(splitReference("a\n— x")).toEqual({ text: "a\n— x" });
    expect(splitReference("— x")).toEqual({ text: "— x" });
    expect(splitReference("a\n\n—x")).toEqual({ text: "a\n\n—x" });
    expect(splitReference("a\n\n— x\ny")).toEqual({ text: "a\n\n— x\ny" });
  });
});

describe("page quotes with a reference and tags", () => {
  it("text excludes the reference paragraph; tags come from the comment", () => {
    const [q] = extractQuotes("Why #a #b/c\n> one\n>\n> — Book p.3\n");
    expect(q.text).toBe("one");
    expect(q.reference).toBe("Book p.3");
    expect(q.tags).toEqual(["a", "b/c"]);
    expect(q.comment).toBe("Why #a #b/c");
  });
  it("a quote without them is unchanged (no extra keys)", () => {
    const [q] = extractQuotes("> one\n> two\n");
    expect(q).toEqual({ comment: "", text: "one\ntwo", line: 0, start: 0, end: 11 });
  });
  it("filter matches reference and tags", () => {
    const items = [
      { comment: "", text: "a", source: "s", reference: "Surah", tags: ["deen/x"] },
      { comment: "", text: "b", source: "s" },
    ];
    expect(filterQuotes(items, "surah")).toHaveLength(1);
    expect(filterQuotes(items, "#deen")).toHaveLength(1);
    expect(filterQuotes(items, "")).toHaveLength(2);
  });
});

const SAMPLE = "Comment. #tag1 #cat/tag3\n> line 1\n> line 2\n>\n> — Surah 2:255\n\n> bare\n\nnotes here\n\nC2\n> x\n";

describe("parseInbox", () => {
  it("reads comment, tags, text, reference and ranges", () => {
    const b = parseInbox(SAMPLE);
    expect(b.map((x) => x.text)).toEqual(["line 1\nline 2", "bare", "x"]);
    expect(b[0]).toMatchObject({ comment: "Comment. #tag1 #cat/tag3", tags: ["tag1", "cat/tag3"], reference: "Surah 2:255", line: 0 });
    expect(b[0].raw).toBe("Comment. #tag1 #cat/tag3\n> line 1\n> line 2\n>\n> — Surah 2:255");
    expect(SAMPLE.slice(b[0].start, b[0].end)).toBe(b[0].raw);
    expect(b[1]).toMatchObject({ comment: "", tags: [], line: 6 });
    expect(b[1].reference).toBeUndefined();
    expect(b[2].comment).toBe("C2");
  });
  it("a comment is only the line directly above; a blank line separates", () => {
    expect(parseInbox("c\n\n> q")[0].comment).toBe("");
  });
  it("skips fenced code and empty quotes, handles CRLF", () => {
    expect(parseInbox("```\n> no\n```\n>\n> yes\n")).toHaveLength(1);
    const b = parseInbox("c #t\r\n> a\r\n> b\r\n\r\n> z\r\n");
    expect(b.map((x) => x.text)).toEqual(["a\nb", "z"]);
    expect(b[0].tags).toEqual(["t"]);
    expect(b[0].raw).toBe("c #t\r\n> a\r\n> b");
  });
  it("never throws on odd input", () => {
    const junk = ["", "\n\n", ">", "> ", "—", "```", "#", ">>>>", "\r", "a\n>\n> —", "> — x", "\0\u0001>", "# t\n> q"];
    for (const j of junk) expect(() => parseInbox(j)).not.toThrow();
    // fuzz-ish
    const alphabet = ["> ", ">", "\n", "\r\n", "— ", "#t ", "`", "```", "x", " ", "\n\n"];
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let n = 0; n < 300; n++) {
      let s = "";
      for (let k = 0; k < 20; k++) s += alphabet[Math.floor(rnd() * alphabet.length)];
      const bs = parseInbox(s);
      for (const b of bs) expect(s.slice(b.start, b.end)).toBe(b.raw);
      if (bs.length) {
        const out = removeQuote(s, bs[0]);
        expect(out).not.toBeNull();
        expect(parseInbox(out!).length).toBeLessThanOrEqual(bs.length);
      }
    }
  });
});

describe("formatQuote", () => {
  it("writes comment with tags, every quote line marked, blank as >, reference last", () => {
    expect(formatQuote({ comment: "Hi", tags: ["a", "#b"], text: "l1\n\nl3", reference: "Ref" })).toBe("Hi #a #b\n> l1\n>\n> l3\n>\n> — Ref");
  });
  it("does not repeat a tag already in the comment; tags-only becomes the comment line", () => {
    expect(formatQuote({ comment: "x #A", tags: ["a", "b"], text: "q" })).toBe("x #A #b\n> q");
    expect(formatQuote({ tags: ["a", "b c", "12"], text: "q" })).toBe("#a\n> q");
    expect(formatQuote({ text: "q" })).toBe("> q");
  });
  it("keeps a nested quote and collapses a multi-line comment", () => {
    expect(formatQuote({ comment: "a\nb", text: "> nested" })).toBe("a b\n> > nested");
  });
  it("round-trips through the parser", () => {
    const d = { comment: "Why? #x/y", text: "a\n\nb", reference: "Source 1" };
    const [b] = parseInbox(formatQuote(d));
    expect(b).toMatchObject({ comment: "Why? #x/y", text: "a\n\nb", reference: "Source 1", tags: ["x/y"] });
  });
  it("a nested quote text round-trips", () => {
    expect(parseInbox(formatQuote({ text: "> in" }))[0].text).toBe("> in");
  });
});

describe("appendQuote / replaceQuote / removeQuote", () => {
  it("appends separated by one blank line, creating from empty", () => {
    expect(appendQuote("", { text: "a" })).toBe("> a\n");
    expect(appendQuote("> a\n", { text: "b" })).toBe("> a\n\n> b\n");
    expect(appendQuote("> a", { text: "b" })).toBe("> a\n\n> b\n");
    expect(appendQuote("> a\n\n\n", { text: "b" })).toBe("> a\n\n> b\n");
  });
  it("appends with CRLF when the file uses it", () => {
    expect(appendQuote("> a\r\n", { comment: "c", text: "b" })).toBe("> a\r\n\r\nc\r\n> b\r\n");
  });
  it("replaces one block and leaves the rest byte for byte", () => {
    const b = parseInbox(SAMPLE);
    const out = replaceQuote(SAMPLE, b[1], { comment: "new", text: "Z" })!;
    expect(out).toBe(SAMPLE.replace("> bare", "new\n> Z"));
  });
  it("is null when the block moved or changed", () => {
    const b = parseInbox(SAMPLE);
    expect(replaceQuote("x\n" + SAMPLE, b[0], { text: "q" })).toBeNull();
    expect(removeQuote(SAMPLE.replace("bare", "bar"), b[1])).toBeNull();
    expect(removeQuote("", b[0])).toBeNull();
  });
  it("removes a block with one blank line", () => {
    const t = "> a\n\n> b\n\n> c\n";
    const b = parseInbox(t);
    expect(removeQuote(t, b[1])).toBe("> a\n\n> c\n");
    expect(removeQuote(t, b[0])).toBe("> b\n\n> c\n");
    expect(removeQuote(t, b[2])).toBe("> a\n\n> b\n");
    expect(removeQuote("> a\n", parseInbox("> a\n")[0])).toBe("");
    expect(removeQuote("> a", parseInbox("> a")[0])).toBe("");
  });
  it("removal is CRLF safe and keeps other text", () => {
    const t = "intro\r\n\r\n> a\r\n\r\n> b\r\n";
    const out = removeQuote(t, parseInbox(t)[0])!;
    expect(out).toBe("intro\r\n\r\n> b\r\n");
    const t2 = "> a\r\n\r\n> b\r\n";
    expect(removeQuote(t2, parseInbox(t2)[1])).toBe("> a\r\n");
  });
  it("replace in a CRLF file writes CRLF", () => {
    const t = "> a\r\n";
    expect(replaceQuote(t, parseInbox(t)[0], { comment: "c", text: "x\ny" })).toBe("c\r\n> x\r\n> y\r\n");
  });
});
