import { describe, expect, it } from "vitest";
import { CONCEPTS_NAME, MANIFEST_NAME, isBookFile } from "../../src/core/manifestName";
import {
  appendConcept, cleanTerm, filterConcepts, findConcept, formatConcept, parseConcepts, removeConceptLine, replaceConceptLine,
} from "../../src/core/concepts";

const shape = (t: string) => parseConcepts(t).map((c) => [c.term, c.definition, c.line]);

describe("parseConcepts", () => {
  it("reads the three dash styles, with and without a definition", () => {
    const t = "- **a** — one\n- **b** – two\n- **c** - three\n- **d**\n";
    expect(shape(t)).toEqual([["a", "one", 0], ["b", "two", 1], ["c", "three", 2], ["d", "", 3]]);
  });
  it("tolerates * bullets, indentation and odd spacing", () => {
    expect(shape("* **a**—one\n  - **b**   —   two  \n-   **c**  -  x\n")).toEqual([["a", "one", 0], ["b", "two", 1], ["c", "x", 2]]);
  });
  it("an empty definition after the dash is no definition", () => {
    expect(shape("- **a** —\n- **b** - \n- **c** —   \n")).toEqual([["a", "", 0], ["b", "", 1], ["c", "", 2]]);
  });
  it("keeps dashes inside a definition", () => {
    expect(shape("- **a** — x — y - z\n")).toEqual([["a", "x — y - z", 0]]);
  });
  it("ignores every other line", () => {
    const t = "# Concepts\n\nnotes\n- plain item\n- **a** trailing words\n- **a**-glued\n- ****\n- **x** and **y** — z\n1. **n** — m\n- **ok**\n";
    expect(shape(t)).toEqual([["ok", "", 9]]);
  });
  it("reads CRLF text", () => {
    expect(shape("- **a** — one\r\n- **b**\r\n")).toEqual([["a", "one", 0], ["b", "", 1]]);
  });
  it("gives offsets of the bold term", () => {
    const t = "intro\n- **Prime** — p\n";
    const [c] = parseConcepts(t);
    expect(t.slice(c.start, c.end)).toBe("**Prime**");
    expect(c.ch).toBe(2);
    expect(c.lineStart).toBe(6);
  });
  it("keeps duplicates, case-insensitive lookup finds the first", () => {
    const cs = parseConcepts("- **Foo** — 1\n- **foo** — 2\n");
    expect(cs).toHaveLength(2);
    expect(findConcept(cs, "FOO")?.definition).toBe("1");
    expect(findConcept(cs, "bar")).toBeUndefined();
  });
});

describe("formatConcept", () => {
  it("writes with and without a definition", () => {
    expect(formatConcept("a", "b")).toBe("- **a** — b");
    expect(formatConcept("a")).toBe("- **a**");
    expect(formatConcept("a", "   ")).toBe("- **a**");
  });
  it("flattens newlines and removes bold markers from the term", () => {
    expect(formatConcept(" a **b**\n c ", "x\ny\n\nz")).toBe("- **a b c** — x y z");
    expect(cleanTerm("**")).toBe("");
  });
  it("round-trips through the parser", () => {
    for (const [t, d] of [["a", "b"], ["Two words", ""], ["ünï", "x — y"], ["a*b", "c"]]) {
      const [c] = parseConcepts(formatConcept(t, d) + "\n");
      expect([c.term, c.definition]).toEqual([t, d]);
    }
  });
});

describe("appendConcept", () => {
  it("creates the content of a missing file", () => {
    expect(appendConcept("", "a", "b")).toBe("- **a** — b\n");
  });
  it("adds after a final newline or adds one", () => {
    expect(appendConcept("- **x**\n", "a")).toBe("- **x**\n- **a**\n");
    expect(appendConcept("- **x**", "a")).toBe("- **x**\n- **a**\n");
  });
  it("leaves lines that are not concepts exactly as they were", () => {
    const t = "# My concepts\n\nsome note  \n- not one\n";
    expect(appendConcept(t, "a", "b")).toBe(t + "- **a** — b\n");
  });
  it("keeps CRLF files CRLF", () => {
    expect(appendConcept("- **x**\r\n", "a")).toBe("- **x**\r\n- **a**\r\n");
  });
});

describe("replaceConceptLine and removeConceptLine", () => {
  const t = "# T\n- **a** — one\n\n- **b**\nend\n";
  it("rewrites the one line", () => {
    expect(replaceConceptLine(t, 1, { term: "A", definition: "one" }, "a2", "two")).toBe("# T\n- **a2** — two\n\n- **b**\nend\n");
    expect(replaceConceptLine(t, 3, { term: "b", definition: "" }, "b", "now defined")).toBe("# T\n- **a** — one\n\n- **b** — now defined\nend\n");
  });
  it("refuses when the line changed or moved", () => {
    expect(replaceConceptLine(t, 2, { term: "a", definition: "one" }, "x")).toBeNull();
    expect(replaceConceptLine(t, 1, { term: "a", definition: "other" }, "x")).toBeNull();
    expect(replaceConceptLine(t, 9, { term: "a", definition: "one" }, "x")).toBeNull();
    expect(removeConceptLine(t, 0, { term: "a", definition: "one" })).toBeNull();
  });
  it("removes the one line and nothing else", () => {
    expect(removeConceptLine(t, 1, { term: "a", definition: "one" })).toBe("# T\n\n- **b**\nend\n");
  });
  it("keeps a CR when rewriting a CRLF line", () => {
    expect(replaceConceptLine("- **a**\r\n", 0, { term: "a", definition: "" }, "a", "d")).toBe("- **a** — d\r\n");
  });
});

describe("filterConcepts", () => {
  const cs = parseConcepts("- **Alpha** — first\n- **Beta**\n");
  it("matches term or definition, case-insensitively", () => {
    expect(filterConcepts(cs, "ALP").map((c) => c.term)).toEqual(["Alpha"]);
    expect(filterConcepts(cs, "first").map((c) => c.term)).toEqual(["Alpha"]);
    expect(filterConcepts(cs, " ")).toHaveLength(2);
    expect(filterConcepts(cs, "zzz")).toEqual([]);
  });
});

describe("file names", () => {
  it("the concepts file is a book file, not a page", () => {
    expect(CONCEPTS_NAME).toBe("BOOKSPACE_CONCEPTS.md");
    expect(isBookFile(CONCEPTS_NAME) && isBookFile(MANIFEST_NAME)).toBe(true);
    expect(isBookFile("Other.md")).toBe(false);
  });
});
