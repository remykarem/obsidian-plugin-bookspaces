import { describe, expect, it } from "vitest";
import { MAX_TERMS, buildMatcher, findMatches, isWordChar } from "../../src/core/termMatcher";

const hits = (terms: string[], text: string) => {
  const m = buildMatcher(terms);
  return m ? findMatches(m, text).map((x) => text.slice(x.from, x.to)) : [];
};

describe("buildMatcher", () => {
  it("is null with no usable terms", () => {
    expect(buildMatcher([])).toBeNull();
    expect(buildMatcher(["", "   ", "x".repeat(200)])).toBeNull();
  });
  it("drops case-insensitive duplicates", () => {
    expect(buildMatcher(["Cache", "cache", "CACHE"])!.size).toBe(1);
  });
  it("caps the number of terms, keeping the first ones", () => {
    const terms = Array.from({ length: MAX_TERMS + 50 }, (_, i) => `term${i}x`);
    const m = buildMatcher(terms)!;
    expect(m.size).toBe(MAX_TERMS);
    expect(findMatches(m, "term0x term4999x term5000x").length).toBe(2);
  });
});

describe("findMatches", () => {
  it("ignores case and reports the lower-cased key", () => {
    const m = buildMatcher(["Load Balancer"])!;
    const r = findMatches(m, "a LOAD balancer here");
    expect(r).toEqual([{ from: 2, to: 15, key: "load balancer" }]);
  });
  it("marks every occurrence", () => {
    expect(hits(["cache"], "cache, a Cache and the cache.")).toEqual(["cache", "Cache", "cache"]);
  });
  it("matches whole words only", () => {
    expect(hits(["cat"], "concatenate cat category cats scat cat_ cat9 9cat")).toEqual(["cat"]);
    expect(hits(["cat"], "(cat) cat-food cat's")).toEqual(["cat", "cat", "cat"]);
  });
  it("is Unicode aware", () => {
    expect(hits(["café"], "un café, cafés, ÉCAFÉ, café")).toEqual(["café", "café"]);
    expect(hits(["ñu"], "ñu piñu Ñu")).toEqual(["ñu", "Ñu"]);
    expect(hits(["日本"], "日本 and 日本語")).toEqual(["日本"]); // no spaces in CJK: a longer run is one word
  });
  it("handles astral characters and combining marks", () => {
    expect(hits(["𝒳"], "a 𝒳 b x𝒳")).toEqual(["𝒳"]);
    expect(hits(["e"], "é e")).toEqual(["e"]); // e + combining acute is one word
    expect(hits(["name"], "😀name😀")).toEqual(["name"]);
  });
  it("matches terms that end or start with punctuation without \\b", () => {
    expect(hits(["C++"], "I like C++ and C+++, not C+")).toEqual(["C++", "C++"]);
    expect(hits(["C++"], "xC++ is not")).toEqual([]); // starts in a word
    expect(hits([".NET"], "use .NET or ASP.NET")).toEqual([".NET", ".NET"]);
    expect(hits(["C#"], "C# is; AC# no; C#x yes")).toEqual(["C#", "C#"]);
    expect(hits(["(a)"], "see (a) and b(a)")).toEqual(["(a)", "(a)"]);
  });
  it("a term ending in a word character may not be followed by a word character", () => {
    expect(hits(["node.js"], "node.js, node.jsx")).toEqual(["node.js"]);
  });
  it("treats regex metacharacters literally", () => {
    expect(hits(["a.b"], "a.b aXb")).toEqual(["a.b"]);
    expect(hits(["a|b", "(x)", "[y]", "z*", "^s$", "\\d"], "a|b (x) [y] z* ^s$ \\d ab x y zz s 5")).toEqual(["a|b", "(x)", "[y]", "z*", "^s$", "\\d"]);
  });
  it("the longest term wins where terms overlap", () => {
    expect(hits(["load", "load balancer", "balancer"], "a load balancer and a load")).toEqual(["load balancer", "load"]);
    expect(hits(["new", "new york", "new york city"], "new york city, new york, new")).toEqual(["new york city", "new york", "new"]);
  });
  it("falls back to the shorter term when the longer one is not a whole word", () => {
    expect(hits(["load", "load balancer"], "load balancers")).toEqual(["load"]);
  });
  it("never overlaps marks", () => {
    const m = buildMatcher(["ab cd", "cd ef"])!;
    expect(findMatches(m, "ab cd ef").map((x) => [x.from, x.to])).toEqual([[0, 5]]);
  });
  it("continues after a match and honours the character before the text", () => {
    const m = buildMatcher(["go"])!;
    expect(findMatches(m, "go go", true).map((x) => x.from)).toEqual([3]);
    expect(findMatches(m, "go go", false).map((x) => x.from)).toEqual([0, 3]);
  });
  it("is fast on long text with many terms", () => {
    const terms = Array.from({ length: 4000 }, (_, i) => `word${i}z`);
    const m = buildMatcher(terms)!;
    const text = "lorem ipsum word12z dolor ".repeat(20000);
    const t0 = Date.now();
    expect(findMatches(m, text).length).toBe(20000);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe("isWordChar", () => {
  it("is letters, digits, marks and underscore", () => {
    for (const c of ["a", "É", "9", "_", "日", "́"]) expect(isWordChar(c)).toBe(true);
    for (const c of [" ", "-", "+", "'", ".", "#"]) expect(isWordChar(c)).toBe(false);
  });
});
