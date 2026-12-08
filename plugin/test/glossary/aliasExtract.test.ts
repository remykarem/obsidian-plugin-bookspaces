import { describe, expect, it } from "vitest";
import { extractTerms, type Term } from "../../src/glossary/glossaryExtract";

const names = (ts: Term[]) => ts.map((t) => t.term);
/** The text an entry's bold span covers. */
const at = (md: string, t: Term) => md.slice(t.start, t.end);

describe("extractTerms: aliases, each head shape", () => {
  it("**main** — definition: no aliases, as before", () => {
    const [t] = extractTerms("**main** — a definition");
    expect(t).toMatchObject({ term: "main", sentence: "a definition", lone: false });
    expect(t.aliases).toBeUndefined();
    expect(t.aliasOf).toBeUndefined();
  });

  it("**main** / **a1** / **a2** — definition", () => {
    const md = "**main** / **a1** / **a2** — a definition";
    const ts = extractTerms(md);
    expect(names(ts)).toEqual(["main", "a1", "a2"]);
    expect(ts[0]).toMatchObject({ sentence: "a definition", hl: [0, 0], lone: false, aliases: ["a1", "a2"] });
    expect(ts[1]).toMatchObject({ aliasOf: "main", mainStart: 0, sentence: "", lone: false });
    expect(ts[2]).toMatchObject({ aliasOf: "main", mainStart: 0 });
    expect(ts.map((t) => at(md, t))).toEqual(["**main**", "**a1**", "**a2**"]);
  });

  it('**main** (aka "**a1**") — definition', () => {
    const md = '**main** (aka "**a1**") — a definition';
    const ts = extractTerms(md);
    expect(names(ts)).toEqual(["main", "a1"]);
    expect(ts[0].sentence).toBe("a definition");
    expect(ts[1].aliasOf).toBe("main");
    expect(at(md, ts[1])).toBe("**a1**");
  });

  it("a quoted alias with no label (the author's own line)", () => {
    const md = '**Immediate consistency** (“**transactional**”) — "What you write, is what you immediately get"';
    const ts = extractTerms(md);
    expect(names(ts)).toEqual(["Immediate consistency", "transactional"]);
    expect(ts[0]).toMatchObject({ sentence: '"What you write, is what you immediately get"', lone: false, aliases: ["transactional"] });
    expect(ts[1]).toMatchObject({ aliasOf: "Immediate consistency", sentence: "" });
  });

  it("a bare bold alias in a list item, no definition: a lone main term and an alias", () => {
    const ts = extractTerms("* **SSR** (**server-side rendering**)");
    expect(names(ts)).toEqual(["SSR", "server-side rendering"]);
    expect(ts[0]).toMatchObject({ lone: true, aliases: ["server-side rendering"] });
    expect(ts[0].sentence).toBe("SSR");
    expect(ts[1]).toMatchObject({ aliasOf: "SSR", sentence: "" });
  });

  it("a label's dot does not end the sentence of a mid-sentence head", () => {
    const md = 'An application is **idempotent** (n. "**idempotency**") if it is not adversely affected when the _same_ message is processed more than once.';
    const ts = extractTerms(md);
    expect(names(ts)).toEqual(["idempotent", "idempotency"]);
    expect(ts[0].sentence).toBe("An application is idempotent if it is not adversely affected when the same message is processed more than once.");
    expect(ts[0].hl).toEqual([18, 28]);
    expect(ts[0].lone).toBe(false);
  });

  it('**main** (aka "**a1**", "**a2**") and a ; separator', () => {
    expect(names(extractTerms('**main** (aka "**a1**", "**a2**") — d'))).toEqual(["main", "a1", "a2"]);
    expect(names(extractTerms('**main** (aka "**a1**"; "**a2**") — d'))).toEqual(["main", "a1", "a2"]);
  });

  it("any label, curly quotes and no quotes", () => {
    expect(names(extractTerms('**main** (pl. "**a1**") — d'))).toEqual(["main", "a1"]);
    expect(names(extractTerms("**main** (adj. “**a1**”) — d"))).toEqual(["main", "a1"]);
    expect(names(extractTerms("**main** (abbr. **a1**) — d"))).toEqual(["main", "a1"]);
  });

  it("works with the en dash, the spaced hyphen and the colon patterns", () => {
    for (const sep of ["–", " -", ":"]) {
      const ts = extractTerms(`**main** / **a1**${sep} the def`);
      expect(ts[0]).toMatchObject({ term: "main", sentence: "the def", aliases: ["a1"] });
    }
  });

  it("mid-sentence: the sentence rule is unchanged, the aliases are not in the shown sentence", () => {
    const md = 'A **main** (aka "**a1**") is something fast. Other text.';
    const ts = extractTerms(md);
    expect(names(ts)).toEqual(["main", "a1"]);
    expect(ts[0].sentence).toBe("A main is something fast.");
    expect(ts[0].sentence.slice(...ts[0].hl)).toBe("main");
    expect(ts[0].aliases).toEqual(["a1"]);
    expect(at(md, ts[1])).toBe("**a1**");
    const slash = extractTerms("A **main** / **a1** is something fast.");
    expect(slash[0].sentence).toBe("A main is something fast.");
  });

  it("a head with no definition is a lone term", () => {
    const ts = extractTerms("- **main** / **a1**");
    expect(ts[0]).toMatchObject({ term: "main", lone: true, aliases: ["a1"] });
  });
});

describe("extractTerms: aliases, negatives", () => {
  it("(see below) is not an alias list: the entry is unchanged", () => {
    const ts = extractTerms("**main** (see below) — a definition");
    expect(ts).toHaveLength(1);
    expect(ts[0]).toMatchObject({ term: "main", sentence: "main (see below) — a definition" }); // as without any head rule: the sentence
    expect(ts[0].aliases).toBeUndefined();
  });

  it("bold outside a recognised head stays its own term", () => {
    const ts = extractTerms("**one** — def one. And **two** is bold too.");
    expect(names(ts)).toEqual(["one", "two"]);
    expect(ts.every((t) => t.aliasOf === undefined)).toBe(true);
    expect(names(extractTerms("**a** and **b** — def"))).toEqual(["a", "b"]);
  });

  it("an alias of one head is not a term of its own", () => {
    const ts = extractTerms("**main** / **a1** — def\n\n**other** — def two");
    expect(names(ts)).toEqual(["main", "a1", "other"]);
    expect(ts.filter((t) => t.aliasOf === undefined).map((t) => t.term)).toEqual(["main", "other"]);
  });

  it("noise is not an alias (no word)", () => {
    const ts = extractTerms("**main** / **--** — def");
    expect(names(ts)).toEqual(["main"]);
    expect(ts[0].aliases).toBeUndefined();
  });

  it("a head split over two lines of a paragraph has no aliases", () => {
    const ts = extractTerms("**main** /\n**a1** — def");
    expect(ts.find((t) => t.term === "main")?.aliases).toBeUndefined();
  });
});

describe("extractTerms: offsets", () => {
  const md = "Intro line.\n\n- **main** / **a1** / **a2** — a definition\n- **x** — y\n";
  const ts = extractTerms(md);
  it("every form has its own bold span, line and column", () => {
    expect(ts.map((t) => at(md, t))).toEqual(["**main**", "**a1**", "**a2**", "**x**"]);
    for (const t of ts) {
      const lines = md.split("\n");
      expect(lines[t.line].slice(t.ch, t.ch + (t.end - t.start))).toBe(md.slice(t.start, t.end));
    }
    expect(ts[1].line).toBe(2);
    expect(ts[1].ch).toBe(md.split("\n")[2].indexOf("**a1**"));
  });
  it("aliases point to their main term and share its line start", () => {
    expect(ts[1]).toMatchObject({ aliasOf: "main", mainStart: ts[0].start, sentenceStart: ts[0].sentenceStart });
    expect(ts[0].sentenceStart).toBe(md.indexOf("- **main**"));
  });
  it("offsets hold inside a block quote and after other text", () => {
    const q = "> Text before. **main** (aka \"**a1**\") — def\n";
    const t = extractTerms(q);
    expect(t.map((x) => at(q, x))).toEqual(["**main**", "**a1**"]);
  });
  it("inline markup in a form is cleaned like any term", () => {
    const t = extractTerms("**main** / ***a*1** — def");
    expect(t[0].term).toBe("main");
  });
  it("extraction is deterministic across calls", () => {
    expect(extractTerms(md)).toEqual(ts);
  });
});
