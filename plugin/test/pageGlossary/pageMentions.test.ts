import { describe, expect, it } from "vitest";
import { buildMatcher } from "../../src/core/termMatcher";
import { fencedRanges, mentionedKeys } from "../../src/pageGlossary/pageMentions";

const m = buildMatcher(["cache", "load balancer", "router"])!;
const keys = (t: string) => [...mentionedKeys(t, m)].sort();

describe("mentionedKeys", () => {
  it("finds whole words, any case, longest term, each key once", () => {
    expect(keys("The Cache and a cache; a Load Balancer. Caches and cachet are not it.")).toEqual(["cache", "load balancer"]);
  });
  it("skips fenced and inline code", () => {
    expect(keys("```\ncache\n```\nand `router` here\n~~~js\nload balancer\n~~~")).toEqual([]);
    expect(keys("```\nx\n```\nA cache.")).toEqual(["cache"]);
  });
  it("skips links, URLs, headings, bold, math, comments, html, tags and frontmatter", () => {
    const text = [
      "---", "title: cache", "---",
      "# cache heading",
      "[[cache]] [cache](cache.md) ![[router]] https://x.io/cache",
      "**load balancer** and __cache__",
      "$cache$ $$\nrouter\n$$ %%cache%% <!-- router --> <span class=\"cache\">x</span> #cache",
    ].join("\n");
    expect(keys(text)).toEqual([]);
  });
  it("still finds terms around skipped parts", () => {
    expect(keys("a `x` cache [[y]] router **bold**")).toEqual(["cache", "router"]);
  });
  it("an unclosed fence runs to the end", () => {
    expect(fencedRanges("a\n```\ncache")).toEqual([{ from: 2, to: 11 }]);
    expect(keys("cache\n```\nrouter")).toEqual(["cache"]);
  });
});
