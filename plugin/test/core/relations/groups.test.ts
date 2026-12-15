import { describe, expect, it } from "vitest";
import {
  BUILTIN_LEAD_INS, CARD_SECTIONS, LEAD_INS, RELATION_TAGS, RelationGraph, distinctMembers, effectiveLeadIns, extractRelations, labelText, labelOf, makeGroup,
  termCard, testLeadIn, type GroupLabel, type Relation,
} from "../../../src/core/relations";
import { resolverFor } from "./helpers";

const R = resolverFor("queue", "fifo", "lifo", "stack", "car", "wheel", "engine", "size", "color");
const read = (text: string, path = "p.md"): Relation[] => extractRelations(text, path, R);
const groupOf = (r: Relation) => r.group;
const label = (r: Relation) => r.group.label;

describe("facet lead-ins (built-in rows)", () => {
  const rows: [string, string, string][] = [
    ["Types of queue by use case", "taxonomy", "Types of <term> by <facet>"],
    ["Kinds of queue by use case", "taxonomy", "Kinds of <term> by <facet>"],
    ["queue types by use case", "taxonomy", "<term> types by <facet>"],
    ["queue kinds by use case", "taxonomy", "<term> kinds by <facet>"],
    ["Parts of queue by use case", "anatomy", "Parts of <term> by <facet>"],
    ["Components of queue by use case", "anatomy", "Components of <term> by <facet>"],
    ["queue parts by use case", "anatomy", "<term> parts by <facet>"],
    ["Examples of queue by use case", "example", "Examples of <term> by <facet>"],
    ["Example of queue by use case", "example", "Example of <term> by <facet>"],
    ["queue examples by use case", "example", "<term> examples by <facet>"],
    ["Properties of queue by use case", "property", "Properties of <term> by <facet>"],
    ["Qualities of queue by use case", "property", "Qualities of <term> by <facet>"],
    ["Characteristics of queue by use case", "property", "Characteristics of <term> by <facet>"],
    ["Attributes of queue by use case", "property", "Attributes of <term> by <facet>"],
  ];
  it.each(rows)("%s", (line, relation, pattern) => {
    expect(testLeadIn(line)).toMatchObject({ relation, subject: "queue", facet: "use case", pattern });
    expect(testLeadIn(`${line}:`)).toMatchObject({ subject: "queue", facet: "use case" });
  });
  it("there is a facet row for every wording listed, and the plain rows are untouched", () => {
    expect(RELATION_TAGS.map((t) => LEAD_INS[t].filter((s) => s.name.endsWith("<facet>")).length)).toEqual([4, 3, 3, 4]);
    expect(LEAD_INS.taxonomy.filter((s) => !s.name.includes("<facet>")).map((s) => s.name)).toEqual(["Types of <term>", "Kinds of <term>", "<term> types", "<term> kinds"]);
    expect(LEAD_INS.taxonomy[4].source).toContain("(?:\\s+by\\s+.+)?"); // the plain Kinds row keeps its optional by-tail
  });
  it("facet rows come before the plain rows of the same relation", () => {
    for (const t of RELATION_TAGS) {
      const names = BUILTIN_LEAD_INS.filter((p) => p.relation === t).map((p) => p.facet);
      expect(names.indexOf(false)).toBeGreaterThan(names.lastIndexOf(true));
      expect(names.includes(true)).toBe(true);
    }
  });
  it("the facet is plain text, trimmed, trailing punctuation dropped, case kept; the by is a whole word", () => {
    expect(testLeadIn("Types of queue by  **Use Case** .")?.facet).toBe("Use Case");
    expect(testLeadIn("Types of queue by [[delivery]] guarantee,")?.facet).toBe("delivery guarantee");
    expect(testLeadIn("Types of queue by use case:")?.facet).toBe("use case");
    expect(testLeadIn("Types of standby")).toMatchObject({ subject: "standby" });
    expect(testLeadIn("Types of standby")?.facet).toBeUndefined();
    expect(testLeadIn("Types of queuebyx")?.facet).toBeUndefined();
    expect(testLeadIn("Types of queue by .")?.facet).toBeUndefined();
  });
  it("a line without by behaves as before", () => {
    expect(testLeadIn("Types of queue")).toEqual({ relation: "taxonomy", pattern: "Types of <term>", subject: "queue", forms: ["queue"] });
    expect(testLeadIn("Parts of queue by")).toMatchObject({ subject: "queue by" });
  });
  it("a plain Kinds line that has a by-tail the facet row did not take still works", () => {
    // the facet row is first, so "by ." gives no facet, but the plain row's optional tail then reads the subject without it
    expect(testLeadIn("Types of queue by .")).toMatchObject({ subject: "queue" });
  });
});

describe("groups from extraction", () => {
  it("one list is one group: its lead-in's page and line", () => {
    const rs = read("# T\n\nTypes of queue:\n- fifo\n- lifo\n");
    expect(rs).toHaveLength(2);
    expect(groupOf(rs[0])).toEqual(groupOf(rs[1]));
    expect(groupOf(rs[0]).source).toEqual({ path: "p.md", line: 2 });
    expect(groupOf(rs[0]).id).toBe(makeGroup({ path: "p.md", line: 2 }).id);
  });
  it("two lists of one term are two groups, in page and line order", () => {
    const rs = read("Types of queue by delivery guarantee:\n- fifo\n\nSome text.\n\nTypes of queue by use case:\n- lifo\n");
    expect(rs.map((r) => [r.group.source.line, r.group.label])).toEqual([[0, { tag: "facet", text: "delivery guarantee" }], [5, { tag: "facet", text: "use case" }]]);
    expect(rs[0].group.id).not.toBe(rs[1].group.id);
  });
  it("label precedence: facet, then the heading above, then the page", () => {
    const rs = read("Types of queue:\n- fifo\n\n## Storage\n\nTypes of queue:\n- lifo\n\n## Order\n\nTypes of queue by use case:\n- stack\n");
    expect(rs.map(label)).toEqual([
      { tag: "page", path: "p.md" },
      { tag: "heading", text: "Storage" },
      { tag: "facet", text: "use case" },
    ]);
  });
  it("a lead-in that is a heading uses the heading ABOVE it, else the page", () => {
    const rs = read("# Queues\n\n## Types of queue\n- fifo\n\n# Other\n\n## Types of queue by use case\n- lifo\n");
    expect(label(rs[0])).toEqual({ tag: "heading", text: "Queues" });
    expect(label(rs[1])).toEqual({ tag: "facet", text: "use case" });
    expect(label(read("## Types of queue\n- fifo\n")[0])).toEqual({ tag: "page", path: "p.md" });
  });
  it("heading text is plain: marks, tags and closing hashes gone", () => {
    expect(label(read("## **Storage** and `disk` ##\n\nTypes of queue:\n- fifo\n")[0])).toEqual({ tag: "heading", text: "Storage and disk" });
  });
  it("a nested lead-in is its own group with its own line", () => {
    const rs = read("## Kinds\n\n- Types of queue by use case:\n  - fifo\n- Types of stack\n  - lifo\n");
    expect(rs.map((r) => [r.group.source.line, r.group.label.tag])).toEqual([[2, "facet"], [4, "heading"]]); // the second has no facet: the heading above names it
  });
  it("an example callout is a group at the callout's line; its facet and the heading label it", () => {
    const rs = read("## Usage\n\n> [!example] Examples of queue by use case\n> - fifo\n\n> [!example] Examples of queue\n> - lifo\n");
    expect(rs.map((r) => [r.group.source.line, r.group.label])).toEqual([[2, { tag: "facet", text: "use case" }], [5, { tag: "heading", text: "Usage" }]]);
  });
  it("the same member in two lists is in two groups; the same text read twice gives equal groups", () => {
    const text = "Types of queue by a:\n- fifo\n\nTypes of queue by b:\n- fifo\n";
    const rs = read(text);
    const g = new RelationGraph([...rs, ...read(text)]);
    expect(g.childGroups("queue", "taxonomy").map((x) => x.items.length)).toEqual([1, 1]);
  });
  it("a user template with {facet} captures it; one without does not", () => {
    const withFacet = effectiveLeadIns({ templates: { taxonomy: ["Sorts of {term} along {facet}"], anatomy: [], example: [], property: [] }, builtins: { taxonomy: true, anatomy: true, example: true, property: true } });
    const rs = extractRelations("Sorts of queue along the axis of time:\n- fifo\n", "p.md", R, withFacet.patterns);
    expect(rs[0].group.label).toEqual({ tag: "facet", text: "the axis of time" });
  });
  it("fuzz: extraction with facet patterns never throws", () => {
    let seed = 99;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const bits = ["Types of queue", " by ", "by", "use case", ":", "\n", "- fifo", "## ", "# Head\n", "> [!example] ", "Examples of queue by x", "  - ", "\t", "**", "queue types by ", "#tag"];
    for (let n = 0; n < 1500; n++) {
      let t = "";
      for (let k = 0, len = 1 + Math.floor(rnd() * 14); k < len; k++) t += bits[Math.floor(rnd() * bits.length)];
      expect(() => extractRelations(t, "p.md", R)).not.toThrow();
    }
  });
});

describe("group labels", () => {
  it("exhaustive text for each label", () => {
    expect(labelText({ tag: "facet", text: "use case" })).toBe("by use case");
    expect(labelText({ tag: "heading", text: "Storage" })).toBe("Storage");
    expect(labelText({ tag: "page", path: "a.md" })).toBeNull();
    expect(() => labelText({ tag: "bogus" } as never)).toThrow();
  });
  it("labelOf: facet over heading over page; empty values do not count", () => {
    expect(labelOf("a.md", "f", "h")).toEqual({ tag: "facet", text: "f" });
    expect(labelOf("a.md", "", "h")).toEqual({ tag: "heading", text: "h" });
    expect(labelOf("a.md", null, "")).toEqual({ tag: "page", path: "a.md" });
  });
});

describe("graph groups: all eight sections", () => {
  const lab = (text: string): GroupLabel => ({ tag: "heading", text });
  const grp = (path: string, line: number, text: string) => ({ ...makeGroup({ path, line }), label: lab(text) });
  const rels: Relation[] = [
    { tag: "taxonomy", parent: "queue", child: { tag: "term", term: "fifo" }, gloss: "", source: { path: "a.md", line: 1 }, group: grp("a.md", 0, "K1") },
    { tag: "taxonomy", parent: "queue", child: { tag: "term", term: "lifo" }, gloss: "", source: { path: "a.md", line: 6 }, group: grp("a.md", 5, "K2") },
    { tag: "taxonomy", parent: "structure", child: { tag: "term", term: "queue" }, gloss: "", source: { path: "b.md", line: 1 }, group: grp("b.md", 0, "S") },
    { tag: "anatomy", whole: "queue", part: { tag: "term", term: "head" }, gloss: "", position: 1, source: { path: "a.md", line: 12 }, group: grp("a.md", 10, "P") },
    { tag: "anatomy", whole: "queue", part: { tag: "term", term: "tail" }, gloss: "", position: 0, source: { path: "a.md", line: 11 }, group: grp("a.md", 10, "P") },
    { tag: "anatomy", whole: "system", part: { tag: "term", term: "queue" }, gloss: "", position: 0, source: { path: "b.md", line: 11 }, group: grp("b.md", 10, "PO") },
    { tag: "example", of: "queue", example: { tag: "term", term: "q1" }, gloss: "", source: { path: "a.md", line: 21 }, group: grp("a.md", 20, "E") },
    { tag: "example", of: "buffer", example: { tag: "term", term: "queue" }, gloss: "", source: { path: "b.md", line: 21 }, group: grp("b.md", 20, "EO") },
    { tag: "property", of: "queue", property: { tag: "term", term: "size" }, gloss: "", source: { path: "a.md", line: 31 }, group: grp("a.md", 30, "PR") },
    { tag: "property", of: "thing", property: { tag: "term", term: "queue" }, gloss: "", source: { path: "b.md", line: 31 }, group: grp("b.md", 30, "PRO") },
  ];
  const g = new RelationGraph(rels);
  const shape = (gs: { label: GroupLabel; items: { member: unknown }[] }[]) => gs.map((x) => [labelText(x.label), x.items.map((i) => (i.member as { term: string }).term)]);
  it("every section is a list of groups", () => {
    const o = g.of("queue");
    expect(Object.keys(o).sort()).toEqual([...CARD_SECTIONS].sort());
    expect(shape(o.kinds)).toEqual([["K1", ["fifo"]], ["K2", ["lifo"]]]);
    expect(shape(o.kindOf)).toEqual([["S", ["structure"]]]);
    expect(shape(o.parts)).toEqual([["P", ["tail", "head"]]]); // anatomy keeps list position
    expect(shape(o.partOf)).toEqual([["PO", ["system"]]]);
    expect(shape(o.examples)).toEqual([["E", ["q1"]]]);
    expect(shape(o.exampleOf)).toEqual([["EO", ["buffer"]]]);
    expect(shape(o.properties)).toEqual([["PR", ["size"]]]);
    expect(shape(o.propertyOf)).toEqual([["PRO", ["thing"]]]);
  });
  it("an inverse group is the parent's list: its label and source", () => {
    const [kindOf] = g.of("queue").kindOf;
    expect(kindOf.source).toEqual({ path: "b.md", line: 0 });
    expect(kindOf.id).toBe(makeGroup({ path: "b.md", line: 0 }).id);
    const down = g.of("structure").kinds[0];
    expect(down.id).toBe(kindOf.id);
  });
  it("a parent with two lists gives its child two groups, one per list", () => {
    const two = new RelationGraph([
      { tag: "taxonomy", parent: "p", child: { tag: "term", term: "x" }, gloss: "", source: { path: "a.md", line: 1 }, group: grp("a.md", 0, "A") },
      { tag: "taxonomy", parent: "p", child: { tag: "term", term: "x" }, gloss: "", source: { path: "a.md", line: 5 }, group: grp("a.md", 4, "B") },
    ]);
    expect(shape(two.of("x").kindOf)).toEqual([["A", ["p"]], ["B", ["p"]]]);
    expect(distinctMembers(two.of("x").kindOf)).toBe(1);
    expect(distinctMembers(two.of("p").kinds)).toBe(1);
  });
  it("counts: the section counts distinct members, each group its own", () => {
    const o = g.of("queue");
    expect(distinctMembers(o.kinds)).toBe(2);
    expect(o.kinds.map((x) => x.items.length)).toEqual([1, 1]);
    expect(distinctMembers([])).toBe(0);
  });
  it("subtree: each member shows its own groups; a cycle is still a leaf", () => {
    const t = new RelationGraph([
      { tag: "taxonomy", parent: "a", child: { tag: "term", term: "b" }, gloss: "", source: { path: "a.md", line: 1 }, group: grp("a.md", 0, "A") },
      { tag: "taxonomy", parent: "b", child: { tag: "term", term: "c" }, gloss: "", source: { path: "a.md", line: 4 }, group: grp("a.md", 3, "B1") },
      { tag: "taxonomy", parent: "b", child: { tag: "term", term: "d" }, gloss: "", source: { path: "a.md", line: 8 }, group: grp("a.md", 7, "B2") },
      { tag: "taxonomy", parent: "c", child: { tag: "term", term: "a" }, gloss: "", source: { path: "a.md", line: 10 }, group: grp("a.md", 9, "C") },
    ]).subtree("a", "taxonomy");
    const b = t.groups[0].children[0];
    expect(b.groups.map((x) => labelText(x.group.label))).toEqual(["B1", "B2"]);
    const c = b.groups[0].children[0];
    expect(c.groups[0].children[0]).toMatchObject({ node: { term: "a" }, groups: [] });
    expect(b.groups[1].children[0].sources).toEqual([{ path: "a.md", line: 8 }]);
  });
  it("termCard carries the groups", () => {
    const c = termCard(null, g, "queue");
    expect(c.relations.kinds).toHaveLength(2);
    expect(c.hasRelations).toBe(true);
    expect(termCard(null, g, "nothing").relations.kinds).toEqual([]);
  });
  it("end to end: two lists of Kinds for one term are two groups", () => {
    const rs = read("Types of queue by delivery guarantee:\n- fifo\n\nTypes of queue by use case:\n- fifo\n- lifo\n");
    const o = new RelationGraph(rs).of("queue");
    expect(o.kinds.map((x) => [labelText(x.label), x.items.length])).toEqual([["by delivery guarantee", 1], ["by use case", 2]]);
    expect(distinctMembers(o.kinds)).toBe(2);
  });
});
