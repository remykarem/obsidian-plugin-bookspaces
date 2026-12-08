import { describe, expect, it } from "vitest";
import { buildTermList, countTerms } from "../../src/core/relatedTerms";

describe("buildTermList", () => {
  it("folds aliases into their main term and keeps the glossary spelling", () => {
    const l = buildTermList([{ term: "Load balancer" }, { term: "LB", aliasOf: "Load balancer" }]);
    expect(l.mainOf.get("lb")).toBe("load balancer");
    expect(l.mainOf.get("load balancer")).toBe("load balancer");
    expect(l.display.get("load balancer")).toBe("Load balancer");
  });
  it("a form that is a main term elsewhere stays itself", () => {
    const l = buildTermList([{ term: "x", aliasOf: "y" }, { term: "x" }, { term: "y" }]);
    expect(l.mainOf.get("x")).toBe("x");
  });
  it("the signature changes with the terms and the folding, not with their order", () => {
    const a = buildTermList([{ term: "a" }, { term: "b" }]).signature;
    expect(buildTermList([{ term: "b" }, { term: "a" }]).signature).toBe(a);
    expect(buildTermList([{ term: "a" }, { term: "b" }, { term: "c" }]).signature).not.toBe(a);
    expect(buildTermList([{ term: "a" }, { term: "b", aliasOf: "a" }]).signature).not.toBe(a);
  });
  it("no terms, no matcher", () => {
    expect(buildTermList([]).matcher).toBeNull();
    expect(countTerms("anything", buildTermList([])).size).toBe(0);
  });
});

describe("countTerms", () => {
  const list = buildTermList([{ term: "Cache" }, { term: "LB", aliasOf: "Load balancer" }, { term: "Load balancer" }]);
  it("counts whole words, case-insensitively, aliases under the main term", () => {
    const c = countTerms("A cache, the CACHE, caches. The lb and a load balancer; LB.", list);
    expect(Object.fromEntries(c)).toEqual({ cache: 2, "load balancer": 3 });
  });
  it("skips code, links, headings, tags and the frontmatter like the term marks", () => {
    const text = "---\ncache: yes\n---\n# cache\n`cache` [[cache]] #cache\n```\ncache\n```\nplain cache\n";
    expect(Object.fromEntries(countTerms(text, list))).toEqual({ cache: 1 });
  });
  it("counts a bold term: the page that defines a term is related to the pages that use it", () => {
    expect(Object.fromEntries(countTerms("**cache**\n\n**load balancer** and a cache\n", list))).toEqual({ cache: 2, "load balancer": 1 });
  });
});
