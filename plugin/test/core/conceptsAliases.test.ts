import { describe, expect, it } from "vitest";
import { appendConcept, formatConcept, parseConcepts, removeConceptLine, replaceConceptLine } from "../../src/core/concepts";

const FILE = [
  "# Concepts",
  "",
  "- **a** / **b** — slash def",
  '- **c** (aka "**d**", "**e**") — paren def',
  "- **f** (see below) — plain",
  "- **g** / **h**",
  "- **i** — single",
  "",
].join("\n");

describe("concepts file: aliases", () => {
  const cs = parseConcepts(FILE);
  it("parses the slash and parenthetical heads", () => {
    expect(cs.map((c) => [c.term, c.definition, (c.aliases ?? []).map((a) => a.term)])).toEqual([
      ["a", "slash def", ["b"]],
      ["c", "paren def", ["d", "e"]],
      ["g", "", ["h"]],
      ["i", "single", []],
    ]);
  });
  it("(see below) is not an alias list and is not a concept line, as before", () => {
    expect(cs.find((c) => c.term === "f")).toBeUndefined();
  });
  it("a concept without aliases has no alias fields (the shape of old lines)", () => {
    const i = cs.find((c) => c.term === "i")!;
    expect(i.aliases).toBeUndefined();
    expect(i.head).toBeUndefined();
  });
  it("each alias has its own bold span", () => {
    for (const c of cs) for (const a of c.aliases ?? []) expect(FILE.slice(a.start, a.end)).toBe(`**${a.term}**`);
    const a = cs[0];
    expect(FILE.slice(a.start, a.end)).toBe("**a**");
    expect(FILE.split("\n")[a.line].slice(a.aliases![0].ch, a.aliases![0].ch + 5)).toBe("**b**");
  });
  it("keeps the head as stored", () => {
    expect(cs[0].head).toBe("**a** / **b**");
    expect(cs[1].head).toBe('**c** (aka "**d**", "**e**")');
  });
  it("curly quotes, other labels and no quotes", () => {
    const t = ["- **a** (pl. “**b**”) — x", "- **c** (n. **d**) — y"].join("\n");
    expect(parseConcepts(t).map((c) => c.aliases?.map((a) => a.term))).toEqual([["b"], ["d"]]);
  });
  it("round trip: a line is written back as parsed, unchanged, when only the definition is edited", () => {
    const out = replaceConceptLine(FILE, 2, { term: "a", definition: "slash def" }, "a", "new def")!;
    expect(out.split("\n")[2]).toBe("- **a** / **b** — new def");
    const out2 = replaceConceptLine(FILE, 3, { term: "c", definition: "paren def" }, "C", "other")!;
    expect(out2.split("\n")[3]).toBe('- **C** (aka "**d**", "**e**") — other');
    expect(out2.split("\n").filter((_, i) => i !== 3)).toEqual(FILE.split("\n").filter((_, i) => i !== 3));
  });
  it("renaming the term drops the aliases (the dialog does not edit them)", () => {
    const out = replaceConceptLine(FILE, 2, { term: "a", definition: "slash def" }, "z", "slash def")!;
    expect(out.split("\n")[2]).toBe("- **z** — slash def");
  });
  it("removing a line keeps the others, and a stale expectation is refused", () => {
    expect(removeConceptLine(FILE, 2, { term: "a", definition: "slash def" })!.split("\n")).toHaveLength(FILE.split("\n").length - 1);
    expect(removeConceptLine(FILE, 2, { term: "a", definition: "wrong" })).toBeNull();
  });
  it("formatConcept with a stored head, and appending leaves other lines alone", () => {
    expect(formatConcept("a", "d", "**a** / **b**")).toBe("- **a** / **b** — d");
    expect(formatConcept("a", "")).toBe("- **a**");
    expect(appendConcept(FILE, "n", "m")).toBe(FILE + "- **n** — m\n");
  });
  it("CRLF files parse the same", () => {
    expect(parseConcepts(FILE.replace(/\n/g, "\r\n")).map((c) => c.aliases?.map((a) => a.term))).toEqual([["b"], ["d", "e"], ["h"], undefined]);
  });
});
