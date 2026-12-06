// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { ReadingSeen, markReading } from "../../src/termMarks/readingMarks";
import { iconIds } from "../helpers/obsidian";
import { bookTerms } from "./helpers";

const terms = bookTerms({ "load balancer": "Spreads requests.", cache: "", "C++": "A language." });

function render(html: string, t: typeof terms | null = terms, open = vi.fn()) {
  const el = document.createElement("div");
  el.innerHTML = html;
  markReading(el, t, open);
  return { el, open, marked: () => [...el.querySelectorAll(".bookspaces-term")].map((x) => x.textContent) };
}

describe("reading-view marks, pages that define a term", () => {
  const t = bookTerms({ cache: "Fast.", router: "Routes.", proxy: "P." }, "Guide", { router: ["Guide/a.md", "Guide/b.md"], proxy: ["Guide/b.md"] });
  const run = (path: string, html: string) => {
    const el = document.createElement("div");
    el.innerHTML = html;
    markReading(el, t, vi.fn(), { path, line: 0, seen: new ReadingSeen() });
    return { marked: [...el.querySelectorAll(".bookspaces-term")].map((x) => x.textContent), icons: el.querySelectorAll(".bookspaces-term-icon").length };
  };
  it("a self-defined term is underlined everywhere with no icon, any case", () => {
    const r = run("Guide/p.md", "<p>Cache and cache, CACHE.</p>");
    expect(r.marked).toEqual(["Cache", "cache", "CACHE"]);
    expect(r.icons).toBe(0);
  });
  it("a term defined elsewhere gets the icon on the first occurrence only", () => {
    const r = run("Guide/q.md", "<p>cache then cache</p>");
    expect(r.marked).toHaveLength(2);
    expect(r.icons).toBe(1);
  });
  it("defined here and elsewhere: no icon on this page, icon on a third", () => {
    expect(run("Guide/a.md", "<p>router router</p>").icons).toBe(0);
    expect(run("Guide/c.md", "<p>router router</p>").icons).toBe(1);
  });
  it("only the self-defined terms lose the icon", () => {
    expect(run("Guide/b.md", "<p>proxy cache router</p>").icons).toBe(1); // cache only
  });
});

describe("reading-view marks", () => {
  it("wraps every occurrence and adds an icon after the first of each term only", () => {
    const r = render("<p>A load balancer and a Cache; cache again, C++.</p>");
    expect(r.marked()).toEqual(["load balancer", "Cache", "cache", "C++"]);
    expect(r.el.querySelectorAll(".bookspaces-term-icon")).toHaveLength(3);
    const [lb, c1, c2, cpp] = [...r.el.querySelectorAll(".bookspaces-term")];
    for (const m of [lb, c1, cpp]) expect(m.nextElementSibling?.className).toBe("bookspaces-term-icon");
    expect(c2.nextElementSibling?.className).toBe("bookspaces-term");
  });

  it("keeps the text unchanged: the icon holds no characters", () => {
    const r = render("<p>The cache, then a load balancer.</p>");
    expect(r.el.textContent).toBe("The cache, then a load balancer.");
  });

  it("uses the lucide help icon", () => {
    const r = render("<p>cache</p>");
    expect(r.el.querySelector(".bookspaces-term-icon")!.getAttribute("data-icon")).toBe("circle-help");
    iconIds.splice(0, iconIds.length, "lucide-help-circle");
    expect(render("<p>cache</p>").el.querySelector(".bookspaces-term-icon")!.getAttribute("data-icon")).toBe("help-circle");
    iconIds.splice(0, iconIds.length, "lucide-circle-help", "lucide-help-circle");
  });

  it("does not mark whole words only partly", () => {
    expect(render("<p>caches and recache and cache_x</p>").marked()).toEqual([]);
  });

  it("skips code, pre, links, headings, bold, math, tags, embeds and svg", () => {
    const r = render(
      `<h2>cache</h2><p><code>cache</code> <a href="#">cache</a> <strong>cache</strong> <b>cache</b>
       <span class="math">cache</span> <a class="tag">cache</a> <span class="internal-embed">cache</span></p>
       <pre><code>cache</code></pre><svg><text>cache</text></svg><p>ok cache</p>`,
    );
    expect(r.marked()).toEqual(["cache"]);
  });

  it("marks inside emphasis and lists, and in each text node separately", () => {
    const r = render("<ul><li>one <em>cache</em></li><li>cache two</li></ul>");
    expect(r.marked()).toEqual(["cache", "cache"]);
  });

  it("does not wrap twice when run again on the same element", () => {
    const r = render("<p>a cache here</p>");
    markReading(r.el, terms, r.open);
    markReading(r.el, terms, r.open);
    expect(r.marked()).toEqual(["cache"]);
    expect(r.el.querySelectorAll(".bookspaces-term-icon")).toHaveLength(1);
  });

  it("skipped regions do not hold the first occurrence", () => {
    const r = render("<p><code>cache</code> <strong>cache</strong> <a href=\"#\">cache</a></p><p>real cache</p><p>later cache</p>");
    expect(r.marked()).toEqual(["cache", "cache"]);
    expect(r.el.querySelectorAll(".bookspaces-term-icon")).toHaveLength(1);
    expect(r.el.querySelectorAll("p")[1].querySelector(".bookspaces-term-icon")).not.toBeNull();
  });

  it("does nothing without terms (marks off, page outside a book)", () => {
    const r = render("<p>cache</p>", null);
    expect(r.el.innerHTML).toBe("<p>cache</p>");
  });

  it("the tooltip is the first entry's text as the Glossary shows it", () => {
    const r = render("<p>a load balancer, a cache</p>");
    const titles = [...r.el.querySelectorAll(".bookspaces-term")].map((x) => x.getAttribute("title"));
    expect(titles).toEqual(["Spreads requests.", "No definition yet"]);
    expect(r.el.querySelector(".bookspaces-term-icon")!.getAttribute("title")).toBe("Spreads requests.");
  });

  it("a click on the icon opens the term from the page, once, and not on the term text", () => {
    const r = render("<p>a load balancer here</p>");
    (r.el.querySelector(".bookspaces-term") as HTMLElement).click();
    expect(r.open).not.toHaveBeenCalled();
    (r.el.querySelector(".bookspaces-term-icon") as HTMLElement).click();
    expect(r.open).toHaveBeenCalledTimes(1);
    expect(r.open).toHaveBeenCalledWith(terms, "load balancer", "");
  });
});

describe("reading-view first occurrence across sections", () => {
  const section = (seen: ReadingSeen, html: string, line: number, path = "Guide/r.md") => {
    const el = document.createElement("div");
    el.innerHTML = html;
    markReading(el, terms, vi.fn(), { path, line, seen });
    return el;
  };
  const icons = (el: HTMLElement) => el.querySelectorAll(".bookspaces-term-icon").length;

  it("the icon is on the first section where the term appears, later sections get the underline only", () => {
    const seen = new ReadingSeen();
    const a = section(seen, "<p>intro without terms</p>", 0);
    const b = section(seen, "<p>a cache here</p>", 4);
    const c = section(seen, "<p>cache again and a load balancer</p>", 8);
    expect([icons(a), icons(b), icons(c)]).toEqual([0, 1, 1]);
    expect(c.querySelectorAll(".bookspaces-term")).toHaveLength(2);
    expect(c.querySelector(".bookspaces-term-icon")!.previousElementSibling!.textContent).toBe("load balancer");
  });

  it("same term in another case, and pages are tracked separately", () => {
    const seen = new ReadingSeen();
    expect(icons(section(seen, "<p>Cache</p>", 0))).toBe(1);
    expect(icons(section(seen, "<p>CACHE</p>", 2))).toBe(0);
    expect(icons(section(seen, "<p>cache</p>", 0, "Guide/other.md"))).toBe(1);
  });

  it("a section skipped by markup (code) does not claim the term", () => {
    const seen = new ReadingSeen();
    expect(icons(section(seen, "<pre><code>cache</code></pre>", 0))).toBe(0);
    expect(icons(section(seen, "<p>cache</p>", 3))).toBe(1);
  });

  it("an earlier section that renders later takes the icon over", () => {
    const seen = new ReadingSeen();
    const late = section(seen, "<p>cache</p>", 10);
    const early = section(seen, "<p>cache</p>", 2);
    expect(icons(early)).toBe(1);
    expect(icons(late)).toBe(0);
  });

  it("re-rendering the block that holds the first occurrence shows the icon there again; other blocks stay plain", () => {
    const seen = new ReadingSeen();
    section(seen, "<p>cache</p>", 2);
    const other = section(seen, "<p>cache</p>", 6);
    expect(icons(section(seen, "<p>cache</p>", 2))).toBe(1);
    expect(icons(other)).toBe(0);
  });

  it("clearing the page (a full re-render) lets the first section claim again", () => {
    const seen = new ReadingSeen();
    section(seen, "<p>cache</p>", 2);
    seen.clear("Guide/r.md");
    expect(icons(section(seen, "<p>cache</p>", 6))).toBe(1);
  });

  it("clicking the icon passes the page path", () => {
    const seen = new ReadingSeen();
    const open = vi.fn();
    const el = document.createElement("div");
    el.innerHTML = "<p>cache</p>";
    markReading(el, terms, open, { path: "Guide/x.md", line: 0, seen });
    (el.querySelector(".bookspaces-term-icon") as HTMLElement).click();
    expect(open).toHaveBeenCalledWith(terms, "cache", "Guide/x.md");
  });
});
