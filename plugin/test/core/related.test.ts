import { describe, expect, it } from "vitest";
import { LINK_BOOST, MAX_TAG_BOOST, MIN_SIMILARITY, TAG_BOOST, TOP_N, idf, rankRelated, scorePercent, weight, type Counts } from "../../src/core/related";

const c = (o: Record<string, number>): Counts => new Map(Object.entries(o));
const pages = (o: Record<string, Record<string, number>>) => new Map(Object.entries(o).map(([p, v]) => [p, c(v)]));

describe("idf and weight", () => {
  it("guards df 0, fewer than two pages and terms in every page", () => {
    expect(idf(10, 0)).toBe(0);
    expect(idf(1, 1)).toBe(0);
    expect(idf(0, 0)).toBe(0);
    expect(idf(5, 5)).toBe(0);
    expect(idf(10, 1)).toBeCloseTo(Math.log(10));
    expect(idf(10, 5)).toBeCloseTo(Math.log(2));
  });
  it("weights counts as 1 + ln(count), none as 0", () => {
    expect(weight(0)).toBe(0);
    expect(weight(1)).toBe(1);
    expect(weight(Math.E)).toBeCloseTo(1 + Math.log(Math.E));
  });
});

describe("rankRelated", () => {
  const base = pages({ a: { x: 2, y: 1 }, b: { x: 1, y: 1 }, c: { z: 3 }, d: {}, e: { q: 1 } });
  it("ranks by cosine similarity, ignoring pages that share nothing", () => {
    const r = rankRelated({ current: "a", pages: base });
    expect(r.map((p) => p.path)).toEqual(["b"]);
    expect(r[0].score).toBeGreaterThan(0.9);
  });
  it("is empty when the current page is unknown", () => {
    expect(rankRelated({ current: "nope", pages: base })).toEqual([]);
  });
  it("N < 2 gives nothing (idf is 0 everywhere)", () => {
    expect(rankRelated({ current: "a", pages: pages({ a: { x: 1 } }) })).toEqual([]);
    expect(rankRelated({ current: "a", pages: pages({ a: { x: 1 }, b: { x: 1 } }) })).toEqual([]);
  });
  it("identical pages score 1 (when the terms are not in every page)", () => {
    const r = rankRelated({ current: "a", pages: pages({ a: { x: 2 }, b: { x: 2 }, c: {} }) });
    expect(r[0].score).toBeCloseTo(1);
  });
  it("an empty current page relates to nothing by terms", () => {
    expect(rankRelated({ current: "d", pages: base })).toEqual([]);
  });
  it("a term on every page counts for nothing, even when shared", () => {
    const r = rankRelated({ current: "a", pages: pages({ a: { all: 3, x: 1 }, b: { all: 3 }, c: { all: 1, x: 1 } }) });
    expect(r.map((p) => p.path)).toEqual(["c"]);
    expect(r[0].shared).toEqual(["x"]);
  });
  it("rare terms weigh more than common ones", () => {
    const p = pages({ a: { rare: 1, common: 1 }, b: { rare: 1 }, c: { common: 1 }, d: { common: 1 }, e: { common: 1 }, f: {} });
    const r = rankRelated({ current: "a", pages: p });
    expect(r.map((x) => x.path).slice(0, 2)).toEqual(["b", "c"]);
  });
  it("keeps the top TOP_N, ties broken by path", () => {
    const o: Record<string, Record<string, number>> = { a: { x: 1 }, zz: {} };
    for (const n of ["b", "c", "d", "e", "f"]) o[n] = { x: 1 };
    const r = rankRelated({ current: "a", pages: pages(o) });
    expect(TOP_N).toBe(3);
    expect(r.map((x) => x.path)).toEqual(["b", "c", "d"]);
  });
  it("drops pages scoring below MIN_SIMILARITY", () => {
    // a long page that mentions the shared term once among many others is a weak match
    const many: Record<string, number> = { shared: 1 };
    for (let i = 0; i < 60; i++) many[`t${i}`] = 1;
    const p = pages({ a: { shared: 1, mine: 1 }, b: many, c: { mine: 1 }, d: {}, e: {}, f: { t1: 1 } });
    const ranked = rankRelated({ current: "a", pages: p });
    expect(ranked.map((x) => x.path)).toEqual(["c"]);
    expect(MIN_SIMILARITY).toBeGreaterThan(0);
  });
  it("a link adds LINK_BOOST either way and lets a page without terms pass", () => {
    const r = rankRelated({ current: "a", pages: base, linked: (p) => p === "d" });
    expect(r.find((x) => x.path === "d")).toEqual({ path: "d", score: LINK_BOOST, shared: [], linked: true });
    expect(LINK_BOOST).toBeGreaterThanOrEqual(MIN_SIMILARITY);
  });
  it("a link adds on top of the similarity and can reorder", () => {
    const p = pages({ a: { x: 1, y: 1 }, b: { x: 1, y: 1 }, c: { x: 1, q: 1 }, d: {}, e: {} });
    const plain = rankRelated({ current: "a", pages: p });
    expect(plain[0].path).toBe("b");
    const boosted = rankRelated({ current: "a", pages: p, linked: (x) => x === "c" });
    expect(boosted.find((x) => x.path === "c")!.score).toBeCloseTo(plain.find((x) => x.path === "c")!.score + LINK_BOOST);
  });
  it("shared tags add TAG_BOOST each, capped; one tag alone is not enough, two are", () => {
    const tags = new Map([["a", new Set(["#1", "#2", "#3", "#4", "#5"])], ["d", new Set(["#1"])], ["e", new Set(["#1", "#2"])], ["f", new Set(["#1", "#2", "#3", "#4", "#5"])]]);
    const p = pages({ a: {}, d: {}, e: {}, f: {}, g: {} });
    const r = rankRelated({ current: "a", pages: p, tags });
    expect(r.map((x) => x.path)).toEqual(["f", "e"]);
    expect(r[0].score).toBeCloseTo(MAX_TAG_BOOST);
    expect(r[1].score).toBeCloseTo(2 * TAG_BOOST);
    expect(TAG_BOOST).toBeLessThan(MIN_SIMILARITY);
  });
  it("names every shared term, rarest first, then more mentions, then alphabetical, with the glossary spelling", () => {
    const p = pages({
      a: { alpha: 1, beta: 1, gamma: 1, delta: 1, epsilon: 1, rare: 1 },
      b: { alpha: 1, beta: 1, gamma: 1, delta: 1, epsilon: 1, rare: 1 },
      c: { alpha: 1, beta: 1, delta: 4 },
      d: { alpha: 1 },
      e: {}, f: {}, g: {}, h: {},
    });
    const display = new Map([["rare", "Rare Term"]]);
    const r = rankRelated({ current: "a", pages: p, display });
    expect(r[0].path).toBe("b");
    // df: rare 2, epsilon 2, gamma 2 are the rarest; the rest are on more pages. Ties by mentions (equal), then name.
    expect(r[0].shared).toEqual(["epsilon", "gamma", "Rare Term", "beta", "delta", "alpha"]);
  });
  it("orders shared terms by idf, then count, then name", () => {
    const p = pages({ a: { one: 1, two: 5, three: 1, four: 1 }, b: { one: 1, two: 1, three: 1, four: 1 }, c: { one: 1, two: 1 }, d: { one: 1 }, e: {}, f: {} });
    const r = rankRelated({ current: "a", pages: p });
    // four and three: df 2; two: df 3; one: df 4. four/three tie on count, so alphabetical: four, three, then two
    expect(r[0].shared).toEqual(["four", "three", "two", "one"]);
  });
  it("count breaks an idf tie", () => {
    const p = pages({ a: { m: 1, n: 3 }, b: { m: 1, n: 1 }, c: {}, d: {} });
    expect(rankRelated({ current: "a", pages: p })[0].shared).toEqual(["n", "m"]);
  });
});

describe("rankRelated limit and maxTerms", () => {
  const many = () => {
    const o: Record<string, Record<string, number>> = { a: { x: 1, y: 1, z: 1 } };
    for (const n of ["b", "c", "d", "e", "f"]) o[n] = { x: 1, y: 1, z: 1 };
    o.g = {};
    o.h = { y: 1 };
    return pages(o);
  };
  it("limit picks how many pages (k=1, k=20 with fewer pages)", () => {
    expect(rankRelated({ current: "a", pages: many() })).toHaveLength(3);
    expect(rankRelated({ current: "a", pages: many(), limit: 1 })).toHaveLength(1);
    expect(rankRelated({ current: "a", pages: many(), limit: 20 }).length).toBeGreaterThan(3);
    expect(rankRelated({ current: "a", pages: many(), limit: 20 }).length).toBeLessThan(20);
  });
  it("maxTerms 0 or missing keeps all shared terms; m keeps the m rarest", () => {
    const p = pages({ a: { m: 1, n: 1, o: 1 }, b: { m: 1, n: 1, o: 1 }, c: { m: 1, n: 1 }, d: { m: 1 }, e: {} });
    const all = rankRelated({ current: "a", pages: p })[0].shared;
    expect(all).toEqual(["o", "n", "m"]);
    expect(rankRelated({ current: "a", pages: p, maxTerms: 0 })[0].shared).toEqual(all);
    expect(rankRelated({ current: "a", pages: p, maxTerms: 2 })[0].shared).toEqual(["o", "n"]);
    expect(rankRelated({ current: "a", pages: p, maxTerms: 50 })[0].shared).toEqual(all);
  });
});

describe("scorePercent", () => {
  it("rounds to the nearest whole percent", () => {
    expect(scorePercent(0.874)).toBe(87);
    expect(scorePercent(0.875)).toBe(88);
    expect(scorePercent(0.5)).toBe(50);
  });
  it("clamps at 100 for boosted scores over 1", () => {
    expect(scorePercent(1)).toBe(100);
    expect(scorePercent(1.3)).toBe(100);
    expect(scorePercent(Infinity)).toBe(100);
  });
  it("never goes below 1", () => {
    expect(scorePercent(0.1)).toBe(10);
    expect(scorePercent(0.001)).toBe(1);
    expect(scorePercent(0)).toBe(1);
    expect(scorePercent(-2)).toBe(1);
  });
  it("is NaN-safe", () => {
    expect(scorePercent(NaN)).toBe(1);
    expect(scorePercent(-Infinity)).toBe(1);
  });
});
