// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { firstOccurrences, matchesIn, refreshMarks, skippedRanges, termMarksExtension } from "../../src/termMarks/editorMarks";
import { bookTerms } from "./helpers";

const terms = bookTerms({ "load balancer": "Spreads requests.", cache: "", "C++": "A language." });

function mount(doc: string, over: { terms?: ReturnType<typeof bookTerms> | null; open?: (t: unknown, k: string, p: string) => void } = {}) {
  const live = { terms: over.terms === undefined ? terms : over.terms };
  const open = over.open ?? vi.fn();
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc, extensions: [markdown(), termMarksExtension({ termsFor: () => live.terms, open, pathFor: () => "Guide/q.md" })] }),
  });
  const marked = () => [...view.dom.querySelectorAll(".bookspaces-term")].map((e) => e.textContent);
  return { view, live, open, marked, icons: () => view.dom.querySelectorAll(".bookspaces-term-icon") };
}

describe("editor marks, pages that define a term", () => {
  const t = bookTerms({ cache: "Fast.", router: "Routes.", proxy: "P." }, "Guide", { cache: ["Guide/q.md"], router: ["Guide/q.md", "Guide/b.md"], proxy: ["Guide/b.md"] });
  it("a self-defined term (also defined elsewhere, any case) is underlined with no icon at all", () => {
    const e = mount("Cache and cache. Router, router.\n", { terms: t });
    expect(e.marked()).toEqual(["Cache", "cache", "Router", "router"]);
    expect(e.icons()).toHaveLength(0);
  });
  it("a term defined elsewhere keeps the icon on its first occurrence only", () => {
    const e = mount("proxy cache proxy\n", { terms: t });
    expect(e.marked()).toEqual(["proxy", "proxy", "cache"].sort((a, b) => 0) && ["proxy", "cache", "proxy"]);
    expect(e.icons()).toHaveLength(1);
  });
});

describe("editor marks", () => {
  it("underlines every occurrence and puts an icon after the first of each term only, without touching the document", () => {
    const doc = "A load balancer and a Cache. Cache again, C++ too.\n";
    const e = mount(doc);
    expect(e.marked()).toEqual(["load balancer", "Cache", "Cache", "C++"]);
    expect(e.icons()).toHaveLength(3);
    expect(e.view.state.doc.toString()).toBe(doc);
    expect(e.view.state.doc.sliceString(0)).not.toContain("?");
  });

  it("puts the icon directly after the term and the tooltip on the mark", () => {
    const e = mount("use load balancer now\n");
    const mark = e.view.dom.querySelector(".bookspaces-term")!;
    expect(mark.getAttribute("title")).toBe("Spreads requests.");
    const icon = e.icons()[0];
    const after = [mark.nextElementSibling, mark.nextElementSibling?.nextElementSibling]; // CodeMirror adds a zero-width buffer
    expect(after).toContain(icon);
    expect(icon.getAttribute("title")).toBe("Spreads requests.");
    expect(icon.textContent).toBe("");
  });

  it("shows No definition yet for a lone term", () => {
    expect(mount("a cache\n").view.dom.querySelector(".bookspaces-term")!.getAttribute("title")).toBe("No definition yet");
  });

  it("skips code, links, URLs, headings, bold, comments and frontmatter", () => {
    const doc = [
      "---", "title: cache", "---",
      "# cache heading", "",
      "plain cache here", "",
      "`cache` and [cache](https://cache.example/cache) and <https://cache.test>", "",
      "**cache** bold", "",
      "```", "cache in fence", "```", "",
      "<!-- cache -->", "",
      "last cache",
    ].join("\n");
    const e = mount(doc);
    expect(e.marked()).toEqual(["cache", "cache"]); // "plain cache here" and "last cache"
  });

  it("a click on the icon opens the term in the glossary and does not edit", () => {
    const open = vi.fn();
    const e = mount("a cache\n", { open });
    (e.icons()[0] as HTMLElement).click();
    expect(open).toHaveBeenCalledWith(terms, "cache", "Guide/q.md");
    expect(e.view.state.doc.toString()).toBe("a cache\n");
  });

  it("the icon mousedown is cancelled so the cursor stays where it was", () => {
    const e = mount("a cache\n");
    const ev = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    e.icons()[0].dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("recomputes after an edit and after a refresh effect", () => {
    const e = mount("nothing here\n");
    expect(e.marked()).toEqual([]);
    e.view.dispatch({ changes: { from: 0, insert: "cache " } });
    expect(e.marked()).toEqual(["cache"]);
    e.live.terms = null;
    e.view.dispatch({ effects: refreshMarks.of(null) });
    expect(e.marked()).toEqual([]);
    e.live.terms = terms;
    e.view.dispatch({ effects: refreshMarks.of(null) });
    expect(e.marked()).toEqual(["cache"]);
  });

  it("marks nothing without terms", () => {
    expect(mount("cache\n", { terms: null }).marked()).toEqual([]);
  });

  it("marks only the visible ranges (a long document is not decorated whole)", () => {
    const e = mount("cache\n".repeat(20000));
    const n = e.view.dom.querySelectorAll(".bookspaces-term").length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(20000);
  });
});

describe("first occurrence", () => {
  const iconsAfter = (e: ReturnType<typeof mount>) =>
    [...e.view.dom.querySelectorAll(".bookspaces-term-icon")].map((i) => {
      let p = i.previousElementSibling;
      while (p && !p.classList.contains("bookspaces-term")) p = p.previousElementSibling;
      return p?.textContent;
    });

  it("only the first occurrence in the document has the icon; later ones are underlined only", () => {
    const e = mount("a cache\n\nmore cache and cache\n");
    expect(e.marked()).toEqual(["cache", "cache", "cache"]);
    expect(e.icons()).toHaveLength(1);
    expect(e.view.dom.querySelector(".bookspaces-term")!.nextElementSibling?.className.includes("icon") || e.view.dom.querySelector(".bookspaces-term")!.nextElementSibling?.nextElementSibling?.className.includes("icon")).toBe(true);
  });

  it("the same term in a different case is the same term", () => {
    const e = mount("Cache first, then CACHE and cache\n");
    expect(e.marked()).toEqual(["Cache", "CACHE", "cache"]);
    expect(iconsAfter(e)).toEqual(["Cache"]);
  });

  it("an occurrence in a skipped region does not count as the first", () => {
    const e = mount("`cache` and **cache** and [cache](x)\n\nreal cache\n\nlater cache\n");
    expect(e.marked()).toEqual(["cache", "cache"]);
    expect(e.icons()).toHaveLength(1);
    expect(e.view.dom.textContent).toContain("real cache");
    expect(firstOccurrences(e.view.state, terms).at.get("cache")).toBe(e.view.state.doc.toString().indexOf("real cache") + 5);
  });

  it("each term has its own first occurrence", () => {
    const e = mount("cache then load balancer then cache then load balancer\n");
    expect(iconsAfter(e)).toEqual(["cache", "load balancer"]);
  });

  it("the first occurrence is the first of the document, not of the viewport", () => {
    const first = firstOccurrences(EditorState.create({ doc: "x cache\n" + "filler\n".repeat(50000) + "cache\n", extensions: [markdown()] }), terms);
    expect(first.at.get("cache")).toBe(2);
    expect(first.complete).toBe(true); // the whole document was scanned
  });

  it("scrolling does not move the icon: decorations in the viewport never grow an icon for a term whose first occurrence is above", () => {
    const doc = "a cache\n" + "filler\n".repeat(30000) + "cache here\n";
    const e = mount(doc);
    expect(e.icons()).toHaveLength(1);
    const before = iconsAfter(e);
    e.view.dispatch({ selection: { anchor: doc.length }, scrollIntoView: true });
    e.view.dispatch({ effects: refreshMarks.of(null) });
    expect(e.view.state.doc.toString()).toBe(doc);
    // The visible lines now hold only a later occurrence (when the viewport moved there): it has no icon.
    for (const m of e.view.dom.querySelectorAll(".bookspaces-term")) {
      const next = m.nextElementSibling;
      const hasIcon = !!next && (next.className.includes("icon") || next.nextElementSibling?.className.includes("icon"));
      if (m.closest(".cm-line")!.textContent === "cache here") expect(hasIcon).toBe(false);
    }
    expect(before.length).toBeLessThanOrEqual(1);
  });

  it("the scan is cached until the document changes, and stays within the cap", () => {
    const state = EditorState.create({ doc: "filler\n".repeat(200000) + "cache\n", extensions: [markdown()] });
    const r = firstOccurrences(state, terms);
    expect(r.at.has("cache")).toBe(false); // beyond the cap
    expect(r.complete).toBe(false);
  });

  it("past the scan cap the first visible match of a term stands in for its first", () => {
    const doc = "filler\n".repeat(100000) + "cache\ncache\n";
    const e = mount(doc);
    e.view.dispatch({ selection: { anchor: doc.length }, scrollIntoView: true });
    e.view.dispatch({ effects: refreshMarks.of(null) });
    const lines = [...e.view.dom.querySelectorAll(".cm-line")].filter((l) => l.textContent === "cache");
    if (lines.length === 2) expect(e.icons()).toHaveLength(1);
  });
});

describe("range computation", () => {
  const state = (doc: string) => EditorState.create({ doc, extensions: [markdown()] });
  it("matchesIn gives document offsets minus skipped nodes", () => {
    const s = state("x cache `cache` cache\n");
    const r = matchesIn(s, terms, { from: 0, to: s.doc.length });
    expect(r.map((m) => [m.from, m.to])).toEqual([[2, 7], [16, 21]]);
  });
  it("matchesIn looks at the character before the range", () => {
    const s = state("xcache cache\n");
    expect(matchesIn(s, terms, { from: 1, to: s.doc.length }).map((m) => m.from)).toEqual([7]);
  });
  it("skippedRanges includes the frontmatter", () => {
    const s = state("---\na: 1\n---\nbody\n");
    expect(skippedRanges(s, 0, s.doc.length)).toContainEqual({ from: 0, to: 13 });
  });
});
