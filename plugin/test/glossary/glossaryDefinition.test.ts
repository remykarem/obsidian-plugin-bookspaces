import { describe, expect, it } from "vitest";
import { LINE_MAX, stripLine, tryLine } from "../../src/glossary/glossaryDefinition";
import { MARK_A, MARK_B } from "../../src/glossary/glossaryInline";
import { extractTerms, SENTENCE_MAX } from "../../src/glossary/glossaryExtract";
import { BUILTIN_COMPILED, compilePatterns, defaultSettings, type GlossarySettings } from "../../src/glossary/glossaryPatterns";

const OK = "^\\*\\*(?<term>.+?)\\*\\*\\s*[—–-]\\s*(?<def>.+)$";
const cfg = (o: Partial<GlossarySettings> & { src?: string[] }): GlossarySettings => ({
  ...defaultSettings(),
  ...o,
  patterns: (o.src ?? []).map((source) => ({ source, enabled: true })),
});
const run = (md: string, o: Partial<GlossarySettings> & { src?: string[] } = {}) => extractTerms(md, compilePatterns(cfg(o)).compiled);
const pair = (md: string, o = {}) => run(md, o).map((t) => [t.term, t.sentence, t.lone]);

describe("definition patterns: the user's example", () => {
  it("shows term and definition, the term not repeated", () => {
    for (const md of ["A line **some keyword phrase** — xxx", "**some keyword phrase** — xxx"]) {
      const [t] = run(md);
      expect(t.term).toBe("some keyword phrase");
      expect(t.sentence).toBe("xxx");
      expect(t.lone).toBe(false);
      expect(t.hl[0]).toBe(t.hl[1]);
      expect(t.sentence).not.toContain("some keyword phrase");
    }
  });
  it("default call (no patterns argument) uses the built-ins", () => {
    expect(extractTerms("**a** — b")[0].sentence).toBe("b");
  });
  it("keeps offsets, line and column of the bold run", () => {
    const md = "intro\n\nA line **term** — d\n";
    const [t] = run(md);
    expect(md.slice(t.start, t.end)).toBe("**term**");
    expect([t.line, t.ch]).toEqual([2, 7]);
    expect(t.sentenceStart).toBe(md.indexOf("A line"));
  });
});

describe("built-in patterns", () => {
  it.each([
    ["**x** — def one", "def one"],
    ["**x** – def one", "def one"],
    ["**x** - def one", "def one"],
    ["**x**: def one", "def one"],
    ["**x**：def one", "def one"],
    ["**x:** def one", "def one"],
    ["**x**— tight", "tight"],
  ])("%s", (md, def) => {
    expect(pair(md)).toEqual([["x", def, false]]);
  });
  it("an unspaced hyphen is not a definition: the sentence is shown", () => {
    expect(pair("The **x**-ray beam.")).toEqual([["x", "The x-ray beam.", false]]);
  });
  it("no match falls back to the containing sentence", () => {
    expect(pair("First. A **cipher** hides data. Last.")).toEqual([["cipher", "A cipher hides data.", false]]);
  });
  it("built-ins off: the sentence is shown, and a colon label stays noise", () => {
    expect(pair("**x** — def", { useBuiltins: false })).toEqual([["x", "x — def", false]]);
    expect(pair("**x**: def", { useBuiltins: false })).toEqual([]);
  });
});

describe("colon relaxation and the label stoplist", () => {
  it("a colon term with a definition is now a term; a bare one stays noise", () => {
    expect(pair("**Key**: a value")).toEqual([["Key", "a value", false]]);
    expect(pair("**Key:** a value")).toEqual([["Key", "a value", false]]);
    expect(pair("**Key**:")).toEqual([]);
    expect(pair("**Key:**")).toEqual([]);
  });
  it("stoplisted labels stay noise for the built-in colon patterns, case-insensitively", () => {
    for (const w of ["Note", "TIP", "Warning", "caution", "Important", "Example", "Examples", "Summary", "Remark", "Hint", "See also", "ToDo"]) {
      expect(pair(`**${w}:** text here`), w).toEqual([]);
      expect(pair(`**${w}**: text here`), w).toEqual([]);
    }
  });
  it("the stoplist does not apply to the dash patterns", () => {
    expect(pair("**Note** — text here")).toEqual([["Note", "text here", false]]);
  });
  it("user patterns are never subject to the stoplist", () => {
    const u = "\\*\\*(?<term>[^*]+?):?\\*\\*:?\\s*(?<def>.+)$";
    expect(pair("**Note:** text here", { src: [u] })).toEqual([["Note", "text here", false]]);
  });
  it("a colon label with a normal word inside bold in running text stays a sentence term", () => {
    expect(pair("This is **important**: really.")).toEqual([]);
  });
});

describe("order and first match wins", () => {
  it("user patterns come before built-ins", () => {
    const u = "\\*\\*(?<term>.+?)\\*\\*\\s*—\\s*(?<def>.+?)\\.\\s*$";
    expect(pair("**x** — one two.", { src: [u] })).toEqual([["x", "one two", false]]);
    expect(pair("**x** — one two.")).toEqual([["x", "one two.", false]]);
  });
  it("among user patterns the first wins; an invalid one is skipped silently", () => {
    const a = "\\*\\*(?<term>.+?)\\*\\*\\s*—\\s*(?<def>.+)$";
    const b = "\\*\\*(?<term>.+?)\\*\\*\\s*—\\s*(?<def>.)";
    expect(pair("**x** — long", { src: [a, b] })[0][1]).toBe("long");
    expect(pair("**x** — long", { src: [b, a] })[0][1]).toBe("l");
    expect(pair("**x** — long", { src: ["(", "(?<term>a)", b] })[0][1]).toBe("l");
  });
  it("a disabled user pattern is not used", () => {
    const c = compilePatterns({ useBuiltins: false, patterns: [{ source: OK, enabled: false }] });
    expect(extractTerms("**x** - y", c.compiled).map((t) => t.sentence)).toEqual(["x - y"]);
  });
  it("custom separator through a user pattern", () => {
    expect(pair("**x** => meaning", { src: ["\\*\\*(?<term>.+?)\\*\\*\\s*=>\\s*(?<def>.+)$"] })).toEqual([["x", "meaning", false]]);
  });
});

describe("which bold run is the term", () => {
  it("the bold run must be inside the term group; otherwise the next pattern, then the sentence", () => {
    const u = "^(?<term>Foo)\\s+(?<def>.+)$";
    expect(pair("Foo and **bar** baz.", { src: [u] })).toEqual([["bar", "Foo and bar baz.", false]]);
  });
  it("a term group that holds the bold markers works too", () => {
    const u = "^(?<term>\\*\\*.+?\\*\\*)\\s*=\\s*(?<def>.+)$";
    expect(pair("**x** = y", { src: [u], useBuiltins: false })).toEqual([["x", "y", false]]);
  });
  it("on a line with several runs, each is tried; a run in the definition falls back to its sentence", () => {
    expect(pair("**a** — one **b** two")).toEqual([
      ["a", "one b two", false],
      ["b", "a — one b two", false],
    ]);
    expect(pair("**a** — x\n**b** — y")).toEqual([["a", "x", false], ["b", "y", false]]);
  });
  it("two runs each with their own definition on one line: the first line match is the leftmost", () => {
    expect(pair("**a** — x; **b** — y").map((p) => p[0])).toEqual(["a", "b"]);
  });
  it("the same term twice on a line shares one dedup key (line start)", () => {
    const r = run("**a** and **a** — x");
    expect(new Set(r.map((t) => t.sentenceStart)).size).toBe(1);
  });
});

describe("empty definition", () => {
  it("a definition that cleans to nothing is a lone term", () => {
    const [t] = run("**x** — [[]]");
    expect(t.lone).toBe(true);
    expect(t.sentence).toBe("x");
  });
});

describe("line stripping", () => {
  it("strips list markers, quotes, checkboxes and whitespace", () => {
    for (const p of ["- ", "* ", "+ ", "1. ", "12) ", "> ", ">> ", "> - ", "- [ ] ", "- [x] ", "   - ", "> 1. [X] "]) {
      expect(pair(`${p}**x** — d`), p).toEqual([["x", "d", false]]);
    }
  });
  it("stripLine reports the shift and caps the length", () => {
    expect(stripLine("  - [ ] **a** — b  ")).toEqual({ text: "**a** — b", shift: 8 });
    expect(stripLine("**a**".padEnd(LINE_MAX + 50, "x")).text).toHaveLength(LINE_MAX);
  });
  it("anchored user patterns see the stripped line", () => {
    expect(pair("- **x** — d", { src: [OK], useBuiltins: false })).toEqual([["x", "d", false]]);
  });
  it("a bold run past the line cap gets no definition", () => {
    const md = "x".repeat(LINE_MAX + 20) + " **late** — def";
    expect(pair(md)[0][1]).not.toBe("def");
    const early = "**early** — " + "y".repeat(LINE_MAX * 2);
    expect(run(early)[0].sentence.length).toBeLessThanOrEqual(SENTENCE_MAX + 1);
  });
});

describe("definition text", () => {
  it("is cleaned like sentences: bold, links, code, wikilinks", () => {
    const [t] = run("**x** — a **b** with [l](http://u.v) and `c*d` and [[Pg|alias]] and *it*");
    expect(t.sentence).toBe("a b with l and c*d and alias and it");
  });
  it("is trimmed to about SENTENCE_MAX with an ellipsis", () => {
    const [t] = run("**x** — " + "word ".repeat(100));
    expect(t.sentence.endsWith("…")).toBe(true);
    expect(t.sentence.length).toBeLessThanOrEqual(SENTENCE_MAX + 1);
  });
  it("does not stop at a sentence end: the whole rest of the line is the definition", () => {
    expect(pair("**x** — First part. Second part.")[0][1]).toBe("First part. Second part.");
  });
});

describe("invalid patterns are ignored at run time", () => {
  it("none of them throws or changes the result", () => {
    const bad = ["(", "(?<term>a)", "", "x".repeat(600), "(?<term>a)(?<def>b", "[", "(?<term>.)(?<term>.)(?<def>.)"];
    const base = pair("A **x** — d");
    expect(pair("A **x** — d", { src: bad })).toEqual(base);
    expect(compilePatterns(cfg({ src: bad })).errors.every((e) => e !== null)).toBe(true);
  });
});

describe("locateTerm with patterns (click jump)", () => {
  it("finds a term only a user pattern accepts", async () => {
    const { locateTerm } = await import("../../src/glossary/glossaryJump");
    const md = "x\n**Note:** text";
    const c = compilePatterns(cfg({ src: ["\\*\\*(?<term>[^*]+?):\\*\\*\\s*(?<def>.+)$"] })).compiled;
    const [t] = extractTerms(md, c);
    expect(locateTerm(md, t, c)).toMatchObject({ line: 1 });
    expect(locateTerm(md, t)).toBeNull();
  });
});

describe("tryLine", () => {
  it("names the first matching pattern and the extracted parts", () => {
    const r = tryLine("- **x** — y", BUILTIN_COMPILED)!;
    expect([r.term, r.def, r.builtin]).toEqual(["x", "y", true]);
    expect(tryLine("plain text", BUILTIN_COMPILED)).toBeNull();
    expect(tryLine("**Note:** text", BUILTIN_COMPILED)).toBeNull();
  });
});

describe("fuzz with random markdown and random (adversarial) patterns", () => {
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pieces = ["**", "*", "_", "`", " — ", " – ", " - ", ": ", ":", "- ", "> ", "1. ", "[ ] ", "\n", "\r\n", "x", "word", " ", "[[", "]]", "[a](u)", "😀", "é", ".", "$", "\\"];
  const pats = [
    OK, "(?<term>.)(?<def>.)", "(?<term>\\*\\*.+?\\*\\*)(?<def>.*)", "^(?<def>.*)(?<term>x)$", "(?<term>[^]*?)(?<def>[^]*)",
    "\\*\\*(?<term>(?:a|b)+?)\\*\\*(?<def>.*)", "(?<def>)(?<term>\\*\\*)", "(?<term>\\w+)\\s*(?<def>\\w*)", "(", "(?<term>a)",
    "(?<term>(?:x|\\*)*?)(?<def>.*?)$", "(?=\\*\\*)(?<term>.{0,5})(?<def>.*)",
  ];
  it("never throws; offsets are valid; definitions hold no markers", () => {
    const r = rng(7);
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    for (let n = 0; n < 1500; n++) {
      const md = Array.from({ length: 1 + Math.floor(r() * 40) }, () => pick(pieces)).join("");
      const set = Array.from({ length: Math.floor(r() * 4) }, () => ({ source: pick(pats), enabled: r() > 0.2 }));
      const c = compilePatterns({ useBuiltins: r() > 0.3, patterns: set });
      for (const t of extractTerms(md, c.compiled)) {
        const slice = md.slice(t.start, t.end);
        expect(slice).toMatch(/^\*\*[\s\S]+\*\*$/);
        expect(slice).not.toContain("\n");
        expect(t.term.length).toBeGreaterThan(0);
        expect(t.sentence).not.toContain(MARK_A);
        expect(t.sentence).not.toContain(MARK_B);
        expect(t.sentence.length).toBeLessThanOrEqual(SENTENCE_MAX + 1);
        if (t.hl[0] !== t.hl[1]) expect(t.sentence.slice(t.hl[0], t.hl[1])).toBe(t.term);
        const lines = md.split("\n");
        expect(lines[t.line].slice(t.ch).startsWith(slice)).toBe(true);
        expect(t.sentenceStart).toBeGreaterThanOrEqual(0);
        expect(t.sentenceStart).toBeLessThanOrEqual(t.start);
      }
    }
  });
});
