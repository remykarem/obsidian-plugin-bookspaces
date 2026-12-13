import { describe, expect, it } from "vitest";
import { extractRelations } from "../../../src/core/relations";
import { ARGUMENT, QUEUES, ex, resolverFor } from "./helpers";

const T = (term: string) => ({ tag: "term", term }) as const;
const X = (text: string) => ({ tag: "text", text }) as const;

describe("extractRelations: the user's real notes", () => {
  it("anatomy: bold subject with an alias, numbered parts keep their position", () => {
    const r = ex(ARGUMENT, "argument", "claim", "reason", "evidence");
    const parts = r.filter((x) => x.tag === "anatomy");
    expect(parts.map((p) => (p.tag === "anatomy" ? [p.whole, p.part, p.gloss, p.position, p.source.line] : []))).toEqual([
      ["argument", T("claim"), "", 0, 1],
      ["argument", T("reason"), "of the claim", 1, 2],
      ["argument", T("evidence"), "what the reason is based on", 2, 3],
    ]);
  });
  it("taxonomy: plain text members stay text with their wording", () => {
    const r = ex(ARGUMENT, "argument", "claim");
    const kinds = r.filter((x) => x.tag === "taxonomy");
    expect(kinds.map((k) => (k.tag === "taxonomy" ? [k.parent, k.child] : []))).toEqual([
      ["claim", X("claim of fact or existence")],
      ["claim", X("claim of definition or classification")],
    ]);
  });
  it("heading form, plural subject; nested bullets are detail, not relations", () => {
    const r = ex(QUEUES, "queue", "Standard queue", "FIFO queue");
    expect(r).toHaveLength(2);
    expect(r.map((x) => (x.tag === "taxonomy" ? [x.parent, x.child, x.gloss] : []))).toEqual([
      ["queue", T("standard queue"), "is designed to prioritise ..."],
      ["queue", T("fifo queue"), "is designed to prioritise:"],
    ]);
  });
  it("Eg. of <term>", () => {
    const r = ex("Eg. of queue:\n- **Standard queue** — a plain one\n- a line", "queue", "standard queue");
    expect(r.map((x) => (x.tag === "example" ? [x.of, x.example, x.gloss] : []))).toEqual([
      ["queue", T("standard queue"), "a plain one"],
      ["queue", X("a line"), ""],
    ]);
  });
});

describe("lead-in forms", () => {
  const kind = (line: string) => ex(`${line}\n- a\n- b`, "queue").map((r) => r.tag);
  it.each([
    ["Types of queue:", "taxonomy"],
    ["Kinds of queue:", "taxonomy"],
    ["Queue types:", "taxonomy"],
    ["Queue kinds:", "taxonomy"],
    ["**Types of queue:**", "taxonomy"],
    ["A queue consists of:", "anatomy"],
    ["An queue consists of:", "anatomy"],
    ["Queue has a few parts:", "anatomy"],
    ["Queue has 3 parts:", "anatomy"],
    ["Queue has the following parts:", "anatomy"],
    ["Parts of queue:", "anatomy"],
    ["Components of queue:", "anatomy"],
    ["A queue is made up of:", "anatomy"],
    ["**Queue** is made up of:", "anatomy"],
    ["Eg. of queue:", "example"],
    ["E.g. of queue:", "example"],
    ["Examples of queue:", "example"],
    ["Example of queue:", "example"],
    ["queue examples:", "example"],
    ["Kinds of queue:", "taxonomy"],
    ["queue kinds:", "taxonomy"],
    ["Examples of a queue:", "example"],
    ["TYPES OF QUEUE:", "taxonomy"],
    ["Properties of queue:", "property"],
    ["Qualities of queue:", "property"],
    ["Characteristics of a queue:", "property"],
    ["Attributes of queue:", "property"],
    ["Queue has the following properties:", "property"],
    ["Queue has the following qualities:", "property"],
    ["The queue has the following characteristics:", "property"],
    ["**Properties of queue:**", "property"],
    ["Properties of queue: #tag", "property"],
  ])("%s", (line, tag) => expect(kind(line)).toEqual([tag, tag]));

  it("property: heading form, undefined subject, members bold/plain/alias, nested lead-in", () => {
    const r = ex("## Properties of queue\n- **size** — how big\n- fifo: ordering\n- **line**\n", "queue", "size", "line => queue");
    expect(r.map((x) => (x.tag === "property" ? [x.of, x.property, x.gloss] : []))).toEqual([
      ["queue", { tag: "term", term: "size" }, "how big"],
      ["queue", { tag: "text", text: "fifo" }, "ordering"],
      ["queue", { tag: "term", term: "queue" }, ""],
    ]);
    expect(ex("Properties of ghost:\n- a", "queue")).toEqual([]);
    expect(ex("Attributes of line:\n- **size**", "queue", "size", "line => queue").map((x) => x.tag === "property" && x.of)).toEqual(["queue"]);
    expect(ex("- Properties of queue\n  - **size**", "queue", "size").map((x) => x.tag)).toEqual(["property"]);
    expect(ex("Properties:\n- a", "queue")).toEqual([]);
  });
  it("a heading needs no colon, a paragraph does", () => {
    expect(kind("### Queue types")).toHaveLength(2);
    expect(kind("Types of queue")).toHaveLength(0);
  });
  it("blank lines between the lead-in and the list are fine; other text is not", () => {
    expect(ex("Types of queue:\n\n\n- a", "queue")).toHaveLength(1);
    expect(ex("Types of queue:\nsomething\n- a", "queue")).toHaveLength(0);
    expect(ex("Types of queue:\n\nsomething else\n\n- a", "queue")).toHaveLength(0);
  });
  it("plural and alias subjects resolve through the term list", () => {
    expect(ex("Types of queues:\n- a", "queue")).toHaveLength(1);
    expect(ex("Types of Q:\n- a", "Q => queue")[0]).toMatchObject({ parent: "queue" });
    expect(ex("Types of queue:\n- Q", "queue", "Q => queue")[0]).toMatchObject({ child: T("queue") });
    expect(ex("Types of categories:\n- a", "category")).toHaveLength(1);
    expect(ex("Types of boxes:\n- a", "box")).toHaveLength(1);
  });
  it("a bold head's alias forms are tried for the subject", () => {
    const r = ex('**Argument** (aka "**research argument**") has a few parts:\n- a', "research argument");
    expect(r[0]).toMatchObject({ tag: "anatomy", whole: "research argument" });
  });
  it("a subject that is not a defined term is ignored, silently", () => {
    expect(ex("Types of unicorn:\n- a\n- b", "queue")).toEqual([]);
  });
  it("a bare Eg: is not a lead-in", () => {
    expect(ex("Eg:\n- a", "queue")).toEqual([]);
    expect(ex("Eg: queue\n- a", "queue")).toEqual([]);
    expect(ex("Examples:\n- a", "queue")).toEqual([]);
  });
  it("a lead-in that is a list item introduces its deeper list; FIFO-style lines do not", () => {
    const r = ex("- **Queue**\n  - Types of queue:\n    - a\n    - b", "queue");
    expect(r).toHaveLength(2);
    expect(ex("- **FIFO queue** is designed to prioritise:\n  - Strict", "queue", "fifo queue")).toEqual([]);
  });
});

describe("lists", () => {
  it("accepts -, *, + and numbers, tabs and spaces; only top-level items are members", () => {
    const text = "Parts of queue:\n+ one\n\t- nested\n+ two\n  1) nested2\n+ three";
    const r = ex(text, "queue");
    expect(r.map((x) => (x.tag === "anatomy" ? [x.part, x.position] : []))).toEqual([[X("one"), 0], [X("two"), 1], [X("three"), 2]]);
  });
  it("a mix of markers is one list", () => {
    expect(ex("Parts of queue:\n- a\n* b\n1. c", "queue")).toHaveLength(3);
  });
  it("a list ends at the next paragraph", () => {
    expect(ex("Parts of queue:\n- a\n- b\n\nAfter\n- c", "queue")).toHaveLength(2);
  });
  it("a task box is dropped; an empty item is skipped but keeps the count", () => {
    const r = ex("Parts of queue:\n- [ ] a\n-\n- c", "queue");
    expect(r.map((x) => (x.tag === "anatomy" ? [x.part, x.position] : []))).toEqual([[X("a"), 0], [X("c"), 2]]);
  });
  it("wikilinks and markdown links name terms", () => {
    const r = ex("Types of queue:\n- [[FIFO queue]]\n- [lifo](x.md) — last in", "queue", "fifo queue", "lifo");
    expect(r.map((x) => (x.tag === "taxonomy" ? [x.child, x.gloss] : []))).toEqual([[T("fifo queue"), ""], [T("lifo"), "last in"]]);
  });
});

describe("member naming", () => {
  const m = (item: string, ...terms: string[]) => {
    const r = ex(`Parts of queue:\n- ${item}`, "queue", ...terms)[0];
    return r && r.tag === "anatomy" ? [r.part, r.gloss] : null;
  };
  it("bold term, with a dash, colon or nothing after", () => {
    expect(m("**head** — first", "head")).toEqual([T("head"), "first"]);
    expect(m("**head**: first", "head")).toEqual([T("head"), "first"]);
    expect(m("**head** - first", "head")).toEqual([T("head"), "first"]);
    expect(m("**head**", "head")).toEqual([T("head"), ""]);
    expect(m("**head:** first", "head")).toEqual([T("head"), "first"]);
  });
  it("alias shapes are read by the head parser; the alias resolves to its main term", () => {
    expect(m('**reason** (pl. "**reasons**") — of the claim', "reason")).toEqual([T("reason"), "of the claim"]);
    expect(m("**SSR** / **server-side rendering** — x", "ssr")).toEqual([T("ssr"), "x"]);
    expect(m("**rsn** — x", "rsn => reason")).toEqual([T("reason"), "x"]);
  });
  it("plain text up to the first spaced dash or colon; trailing punctuation dropped", () => {
    expect(m("tail end. — last")).toEqual([X("tail end"), "last"]);
    expect(m("tail: last")).toEqual([X("tail"), "last"]);
    expect(m("a well-formed thing")).toEqual([X("a well-formed thing"), ""]);
    expect(m("tail,")).toEqual([X("tail"), ""]);
  });
  it("a plain name that is a defined term (plural too) is a term member", () => {
    expect(m("head", "head")).toEqual([T("head"), ""]);
    expect(m("Heads", "head")).toEqual([T("head"), ""]);
  });
  it("bold that is not first makes the item plain text", () => {
    expect(m("the **head** of it", "head")).toEqual([X("the head of it"), ""]);
  });
});

describe("skipped places", () => {
  const list = "Types of queue:\n- a\n- b";
  it.each([
    ["fence", "```\n" + list + "\n```"],
    ["tilde fence", "~~~\n" + list + "\n~~~"],
    ["unclosed fence", "```\n" + list],
    ["frontmatter", "---\n" + list + "\n---\n"],
    ["block comment", "<!--\n" + list + "\n-->"],
    ["obsidian comment", "%%\n" + list + "\n%%"],
    ["one-line comment", "<!-- Types of queue: -->\n- a"],
    ["callout", "> [!note] Title\n> Types of queue:\n> - a\n> - b"],
    ["quote", "> Types of queue:\n> - a"],
    ["math", "$$\n" + list + "\n$$"],
  ])("%s", (_n, text) => expect(ex(text, "queue")).toEqual([]));

  it("a comment, fence or callout between the lead-in and the list breaks them", () => {
    expect(ex("Types of queue:\n%% x %%\n- a", "queue")).toEqual([]);
    expect(ex("Types of queue:\n```\nx\n```\n- a", "queue")).toEqual([]);
    expect(ex("Types of queue:\n> quote\n- a", "queue")).toEqual([]);
  });
  it("text after a closed fence or frontmatter is read", () => {
    expect(ex("---\ntitle: x\n---\n" + list, "queue")).toHaveLength(2);
    expect(ex("```\nx\n```\n" + list, "queue")).toHaveLength(2);
    expect(ex("a <!-- x --> b\n" + list, "queue")).toHaveLength(2);
  });
  it("tables are not parsed", () => {
    expect(ex("Types of queue:\n| a | b |\n|---|---|\n| 1 | 2 |", "queue")).toEqual([]);
  });
  it("CRLF text reads as LF", () => {
    expect(ex("Types of queue:\r\n- a\r\n- b\r\n", "queue")).toHaveLength(2);
  });
});

describe("robustness", () => {
  it("never throws, whatever the resolver or text", () => {
    const boom = () => {
      throw new Error("x");
    };
    expect(extractRelations("Types of queue:\n- a", "p.md", boom)).toEqual([]);
    expect(extractRelations(undefined as unknown as string, "p.md", resolverFor("queue"))).toEqual([]);
    expect(extractRelations("", "p.md", resolverFor("queue"))).toEqual([]);
  });
  it("fuzz: random markdown never throws", () => {
    const bits = ["Types of queue:", "\n", "\n\n", "- ", "* ", "1. ", "\t", "  ", "**", "(aka \"", "**x**", "```", "~~~", "---", "%%", "<!--", "-->", "> ", "|", "# ", "$$", ":", " — ", "queue", "[[a|b]]", "[", "]", "(", ")", "\r", "É", "😀", "Parts of ", "Eg. of ", "has a few parts:"];
    let seed = 12345;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const resolve = resolverFor("queue", "x", "a", "b");
    for (let n = 0; n < 1500; n++) {
      let s = "";
      for (let k = Math.floor(rnd() * 40); k > 0; k--) s += bits[Math.floor(rnd() * bits.length)];
      expect(() => extractRelations(s, "f.md", resolve)).not.toThrow();
    }
  });
});

describe("tags and `by` suffixes", () => {
  const items = "- claim of fact or existence\n- claim of definition or classification";
  it("a trailing #tag (and spaces) after the colon", () => {
    const r = ex(`Types of claim: #taxonomy \n${items}`, "claim");
    expect(r.map((x) => (x.tag === "taxonomy" ? [x.parent, x.child] : []))).toEqual([["claim", X("claim of fact or existence")], ["claim", X("claim of definition or classification")]]);
    expect(ex("Types of claim: #a #b/c\n- x", "claim")).toHaveLength(1);
  });
  it("tag-only lines and blank lines between a heading and its list", () => {
    const text = "## Types of queues\n\n#taxonomy\n\n* **Standard queue** is designed to prioritise higher throughput. This means:\n* **FIFO queue** — x";
    const r = ex(text, "queue", "standard queue", "fifo queue");
    expect(r.map((x) => (x.tag === "taxonomy" ? x.child : null))).toEqual([T("standard queue"), T("fifo queue")]);
    expect(ex("## Types of queues\n#a #b\n- x", "queue")).toHaveLength(1);
  });
  it("`Types of <term> by <words>`, heading with or without a colon", () => {
    const r = ex("## Types of queues by use case\n#taxonomy \n- x", "queue");
    expect(r[0]).toMatchObject({ tag: "taxonomy", parent: "queue" });
    expect(ex("Kinds of queue by use case:\n- x", "queue")).toHaveLength(1);
    expect(ex("### Types of queue by use case:\n- x", "queue")).toHaveLength(1);
    expect(ex("Types of unicorn by use case:\n- x", "queue")).toEqual([]);
  });
  it("a lead-in bullet with a trailing tag and a nested list", () => {
    const text = "- Types of unclear expressions #taxonomy \n  - **Ambiguous** — multiple meanings; eg. bank\n  - **Vague** — x";
    const r = ex(text, "unclear expressions", "ambiguous");
    expect(r.map((x) => (x.tag === "taxonomy" ? [x.parent, x.child, x.gloss] : []))).toEqual([
      ["unclear expressions", T("ambiguous"), "multiple meanings; eg. bank"],
      ["unclear expressions", X("Vague"), "x"],
    ]);
    expect(ex(text, "other")).toEqual([]);
  });
  it("tag-only lines do not break a list", () => {
    expect(ex("Types of queue:\n- a\n#x\n- b", "queue")).toHaveLength(2);
  });
});
