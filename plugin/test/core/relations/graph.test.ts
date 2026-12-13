import { describe, expect, it } from "vitest";
import {
  BUILTIN_LEAD_INS, CARD_SECTIONS, LEAD_INS, RELATION_TAGS, RelationGraph, assertNever, compileLeadIns, edgeOf, extractRelations, labelsOf,
  normKey, orderOf, relationOf, sectionOf, termCard, testLeadIn, type Relation, type RelationTag,
} from "../../../src/core/relations";
import { ARGUMENT, ex, resolverFor } from "./helpers";

const src = (path: string, line: number) => ({ path, line });
const kind = (parent: string, child: string, path = "a.md", line = 0, gloss = ""): Relation => ({
  tag: "taxonomy", parent, child: { tag: "term", term: child }, gloss, source: src(path, line),
});
const part = (whole: string, p: string, position: number, path = "a.md", line = 0): Relation => ({
  tag: "anatomy", whole, part: { tag: "term", term: p }, gloss: "", position, source: src(path, line),
});
const prop = (of: string, p: string, path = "a.md", line = 0, gloss = ""): Relation => ({
  tag: "property", of, property: { tag: "term", term: p }, gloss, source: src(path, line),
});
const names = (items: { member: { tag: string; term?: string; text?: string } }[]) => items.map((i) => i.member.term ?? i.member.text);

describe("RelationGraph", () => {
  it("children and parents, keys normalised", () => {
    const g = new RelationGraph([kind("Queue", "FIFO Queue")]);
    expect(names(g.children("QUEUE", "taxonomy"))).toEqual(["fifo queue"]);
    expect(names(g.parents("fifo  queue", "taxonomy"))).toEqual(["queue"]);
    expect(g.children("queue", "anatomy")).toEqual([]);
  });
  it("a child may have several parents, listed under each", () => {
    const g = new RelationGraph([kind("a", "x"), kind("b", "x")]);
    expect(names(g.parents("x", "taxonomy"))).toEqual(["a", "b"]);
    expect(names(g.children("a", "taxonomy"))).toEqual(["x"]);
    expect(names(g.children("b", "taxonomy"))).toEqual(["x"]);
  });
  it("the same edge from two pages merges and keeps every source; the first gloss with text wins", () => {
    const g = new RelationGraph([kind("a", "x", "p1.md", 3), kind("a", "x", "p2.md", 7, "second"), kind("a", "x", "p2.md", 7, "ignored"), kind("a", "x", "p1.md", 3)]);
    const [c] = g.children("a", "taxonomy");
    expect(g.children("a", "taxonomy")).toHaveLength(1);
    expect(c.sources).toEqual([src("p1.md", 3), src("p2.md", 7)]);
    expect(c.gloss).toBe("second");
  });
  it("anatomy keeps list position; taxonomy keeps page then line", () => {
    const g = new RelationGraph([part("w", "c", 2, "a.md", 5), part("w", "a", 0, "a.md", 3), part("w", "b", 1, "a.md", 4), kind("k", "z", "b.md", 1), kind("k", "y", "a.md", 9), kind("k", "x", "a.md", 2)]);
    expect(names(g.children("w", "anatomy"))).toEqual(["a", "b", "c"]);
    expect(names(g.children("k", "taxonomy"))).toEqual(["x", "y", "z"]);
  });
  it("page order is the order pages first appear", () => {
    const g = new RelationGraph([kind("k", "late", "z.md", 0), kind("k", "early", "a.md", 0)]);
    expect(names(g.children("k", "taxonomy"))).toEqual(["late", "early"]);
  });
  it("ancestors and subtree", () => {
    const g = new RelationGraph([kind("a", "b"), kind("b", "c"), kind("b", "d"), kind("x", "c")]);
    expect(g.ancestors("c", "taxonomy")).toEqual(["b", "x", "a"]);
    const t = g.subtree("a", "taxonomy");
    expect(t.node).toEqual({ tag: "term", term: "a" });
    expect(t.children[0].children.map((c) => c.node)).toEqual([{ tag: "term", term: "c" }, { tag: "term", term: "d" }]);
    expect(g.subtree("a", "taxonomy", { maxDepth: 1 }).children[0].children).toEqual([]);
    expect(g.subtree("zzz", "taxonomy")).toEqual({ node: { tag: "term", term: "zzz" }, gloss: "", children: [] });
  });
  it("cycles never loop or throw; self edges are dropped", () => {
    const g = new RelationGraph([kind("a", "b"), kind("b", "c"), kind("c", "a"), kind("s", "s")]);
    expect(g.ancestors("a", "taxonomy").sort()).toEqual(["b", "c"]);
    const t = g.subtree("a", "taxonomy");
    expect(t.children[0].children[0].children).toEqual([{ node: { tag: "term", term: "a" }, gloss: "", children: [] }]);
    expect(g.children("s", "taxonomy")).toEqual([]);
  });
  it("a diamond is shown under both parents", () => {
    const g = new RelationGraph([kind("r", "a"), kind("r", "b"), kind("a", "x"), kind("b", "x")]);
    const t = g.subtree("r", "taxonomy");
    expect(t.children.map((c) => c.children.map((k) => (k.node.tag === "term" ? k.node.term : "")))).toEqual([["x"], ["x"]]);
  });
  it("of(term) groups everything into the sections", () => {
    const eg: Relation = { tag: "example", of: "queue", example: { tag: "term", term: "q1" }, gloss: "", source: src("a.md", 0) };
    const o = new RelationGraph([kind("queue", "fifo"), kind("structure", "queue"), part("queue", "head", 0), part("system", "queue", 0), eg]).of("Queue");
    expect(names(o.kinds)).toEqual(["fifo"]);
    expect(names(o.kindOf)).toEqual(["structure"]);
    expect(names(o.parts)).toEqual(["head"]);
    expect(names(o.partOf)).toEqual(["system"]);
    expect(names(o.examples)).toEqual(["q1"]);
    expect(o.exampleOf).toEqual([]);
  });
  it("undefinedMembers lists the text members", () => {
    const g = new RelationGraph(extractRelations(ARGUMENT, "p.md", resolverFor("argument", "claim", "reason", "evidence")));
    expect(g.undefinedMembers().map((u) => u.text)).toEqual(["claim of fact or existence", "claim of definition or classification"]);
    expect(g.undefinedMembers()[0]).toMatchObject({ tag: "taxonomy", subject: "claim" });
  });
  it("multi-page merge through extraction", () => {
    const r = resolverFor("queue", "fifo");
    const rels = [...extractRelations("Types of queue:\n- fifo — one", "a.md", r), ...extractRelations("Kinds of queue:\n- fifo — again\n- lifo", "b.md", r)];
    const g = new RelationGraph(rels);
    const kids = g.children("queue", "taxonomy");
    expect(names(kids)).toEqual(["fifo", "lifo"]);
    expect(kids[0].sources.map((s) => s.path)).toEqual(["a.md", "b.md"]);
    expect(kids[0].gloss).toBe("one");
  });
  it("junk input does not throw", () => {
    const g = new RelationGraph([{ tag: "taxonomy", parent: "", child: { tag: "text", text: "" }, gloss: "", source: src("a", 0) }, null as unknown as Relation].filter((x) => x && typeof x === "object" && "tag" in x) as Relation[]);
    expect(g.terms()).toEqual([]);
    expect(g.has("x")).toBe(false);
  });
});

describe("termCard", () => {
  const g = new RelationGraph([kind("queue", "fifo"), part("system", "queue", 0)]);
  it("joins a Glossary line with the graph, leaving both unchanged", () => {
    const entry = { term: "Queue", sentence: "A line of things.", lone: false, aliases: ["Q"], concept: true, extra: 1 };
    const before = JSON.stringify(entry);
    const c = termCard(entry, g, "Queue");
    expect(c).toMatchObject({ key: "queue", term: "Queue", definition: "A line of things.", aliases: ["Q"], concept: true, defined: true, hasRelations: true });
    expect(names(c.relations.kinds)).toEqual(["fifo"]);
    expect(names(c.relations.partOf)).toEqual(["system"]);
    expect(JSON.stringify(entry)).toBe(before);
    expect(Object.keys(entry)).not.toContain("relations");
  });
  it("no definition for a lone term; a term not in the Glossary still has its relations", () => {
    expect(termCard({ term: "Queue", sentence: "Queue", lone: true }, g, "queue").definition).toBeNull();
    const c = termCard(null, g, "fifo");
    expect(c).toMatchObject({ term: "fifo", definition: null, defined: false, aliases: [], hasRelations: true });
    expect(termCard(null, g, "nothing").hasRelations).toBe(false);
  });
  it("the card sections cover every relation, both directions", () => {
    expect(CARD_SECTIONS).toEqual(["kinds", "kindOf", "parts", "partOf", "examples", "exampleOf", "properties", "propertyOf"]);
  });
  it("a card carries properties and propertyOf", () => {
    const pg = new RelationGraph([prop("queue", "size"), prop("buffer", "queue")]);
    const c = termCard(null, pg, "queue");
    expect(names(c.relations.properties)).toEqual(["size"]);
    expect(names(c.relations.propertyOf)).toEqual(["buffer"]);
    expect(c.hasRelations).toBe(true);
  });
});

describe("property graph", () => {
  it("children, parents, multi-parent, merge, cycle guard, subtree, undefined members", () => {
    const g = new RelationGraph([
      prop("a", "size", "x.md", 3, ""), prop("a", "size", "y.md", 1, "how big"), prop("b", "size"), prop("a", "a"),
      prop("size", "unit"), prop("unit", "size"),
      { tag: "property", of: "a", property: { tag: "text", text: "colour" }, gloss: "", source: src("x.md", 5) },
    ]);
    expect(names(g.children("a", "property"))).toEqual(["size", "colour"]);
    const merged = g.children("a", "property")[0];
    expect(merged.gloss).toBe("how big");
    expect(merged.sources).toHaveLength(2);
    expect(names(g.parents("size", "property"))).toEqual(["a", "b", "unit"]);
    expect(g.ancestors("unit", "property").sort()).toEqual(["a", "b", "size", "unit"].filter((x) => x !== "unit").sort());
    expect(g.subtree("a", "property").children.map((c) => c.node)).toHaveLength(2);
    expect(g.undefinedMembers().map((u) => [u.tag, u.text])).toEqual([["property", "colour"]]);
    expect(g.of("a").properties).toHaveLength(2);
    expect(g.of("size").propertyOf).toHaveLength(3);
  });
  it("labels and order", () => {
    expect(labelsOf("property")).toMatchObject({ down: "Properties", up: "Property of" });
    expect(labelsOf("property").tree("queue")).toBe("Properties of queue");
    expect(orderOf("property")).toBe("written");
    expect(sectionOf("property", "down")).toBe("properties");
    expect(sectionOf("property", "up")).toBe("propertyOf");
  });
});

describe("exhaustive switches", () => {
  it("every per-relation table covers every tag", () => {
    expect(Object.keys(LEAD_INS).sort()).toEqual([...RELATION_TAGS].sort());
    for (const t of RELATION_TAGS) {
      expect(LEAD_INS[t].length).toBeGreaterThan(0);
      expect(labelsOf(t).down).toBeTruthy();
      expect(labelsOf(t).up).toBeTruthy();
      expect(sectionOf(t, "down")).not.toBe(sectionOf(t, "up"));
      expect(["position", "written"]).toContain(orderOf(t));
    }
    expect(RELATION_TAGS.map((t) => labelsOf(t).down)).toEqual(["Kinds", "Parts", "Examples", "Properties"]);
    expect(RELATION_TAGS.map((t) => labelsOf(t).up)).toEqual(["Kind of", "Part of", "Example of", "Property of"]);
    expect(labelsOf("anatomy").tree("queue")).toBe("Parts of queue");
    expect(orderOf("anatomy")).toBe("position");
  });
  it("edgeOf and relationOf round-trip every relation", () => {
    for (const t of RELATION_TAGS) {
      const r = relationOf({ tag: t, subject: "s", member: { tag: "text", text: "m" }, gloss: "g", position: 4, source: src("p", 2) });
      expect(r.tag).toBe(t);
      expect(edgeOf(r)).toMatchObject({ tag: t, subject: "s", member: { tag: "text", text: "m" }, gloss: "g", source: src("p", 2) });
      expect(edgeOf(r).position).toBe(t === "anatomy" ? 4 : null);
    }
  });
  it("adding a relation must fail to compile until it is handled (type-level)", () => {
    // If a fourth tag were added to `Relation`, the `never` argument below would no longer type check.
    const probe = (t: RelationTag): string => {
      switch (t) {
        case "taxonomy":
        case "anatomy":
        case "example":
        case "property":
          return t;
        default:
          return assertNever(t);
      }
    };
    expect(RELATION_TAGS.map(probe)).toEqual(["taxonomy", "anatomy", "example", "property"]);
    expect(() => assertNever("bogus" as never)).toThrow();
  });
});

describe("lead-in probe and user patterns", () => {
  it("testLeadIn says relation, subject and pattern, without needing a colon or a defined term", () => {
    expect(testLeadIn("Types of queues:")).toMatchObject({ relation: "taxonomy", subject: "queues", pattern: "Types of <term>" });
    expect(testLeadIn("## Queue types")).toMatchObject({ relation: "taxonomy", subject: "Queue" });
    expect(testLeadIn("**Argument** (aka \"**research argument**\") has a few parts:")).toMatchObject({ relation: "anatomy", subject: "Argument", forms: ["Argument", "research argument"] });
    expect(testLeadIn("Eg:")).toBeNull();
    expect(testLeadIn("hello world")).toBeNull();
    expect(testLeadIn("")).toBeNull();
  });
  it("a user pattern is appended in front, tested and used by extraction", () => {
    const { patterns, errors } = compileLeadIns([{ relation: "example", source: "^instances of (?<term>.+)$" }, { relation: "example", source: "no group" }, { relation: "bogus" as RelationTag, source: "(?<term>x)" }, { relation: "taxonomy", source: "(" }]);
    expect(errors.map((e) => e !== null)).toEqual([false, true, true, true]);
    expect(errors[1]).toMatch(/term/);
    expect(patterns).toHaveLength(1 + BUILTIN_LEAD_INS.length);
    expect(testLeadIn("Instances of queue", patterns)).toMatchObject({ relation: "example", subject: "queue", pattern: "Pattern 1" });
    expect(testLeadIn("Instances of queue")).toBeNull();
    const r = extractRelations("Instances of queue:\n- a", "p.md", resolverFor("queue"), patterns);
    expect(r).toHaveLength(1);
    expect(r[0].tag).toBe("example");
    expect(compileLeadIns([], false).patterns).toEqual([]);
  });
  it("normKey", () => {
    expect(normKey("  Load   Balancer ")).toBe("load balancer");
  });
});
