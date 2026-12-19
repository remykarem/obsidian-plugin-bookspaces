// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { QuotesView } from "../../src/quotes/quotesView";
import { VIEW_TYPE_QUOTES, openQuotes } from "../../src/quotes";
import { quotesIndexFor } from "../../src/quotes/quotesIndex";
import { click, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownRenderer, MarkdownView, WorkspaceLeaf as FakeLeaf, setPlatform } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, q, resetWorld, row, settle } from "../helpers/panel";

beforeEach(() => {
  resetWorld();
  MarkdownRenderer.calls.length = 0;
});

const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const LONG = "> l1\n> l2\n> l3\n> l4\n> l5\n";

/** The Guide vault with quotes (Extra is not listed in the book, so its quote never counts). */
async function quoteVault(fm?: string): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  const set = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await set("Guide/Intro.md", "# Welcome\n\nWhy it matters\n> **Bold** quote with [[Basics]]\n\n```\n> fenced\n```\n");
  await set("Guide/Basics.md", "# Basics Live\n\n> [!note]\n> a callout\n\nSecond thing\n\n> basics quote\n\n---\n\n" + LONG);
  await set("Guide/Advanced.md", "# Advanced\n\nplain\n");
  await set("Guide/Extra.md", "# Extra page\n\n> unlisted\n");
  return app;
}

async function openView(app: FakeApp, root: string | null) {
  const v = new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root }, {} as never);
  await settle(600);
  const el = v.contentEl;
  const items = () => [...el.querySelectorAll<HTMLElement>(".bookspaces-quotes-item")];
  const one = (e: HTMLElement, sel: string) => e.querySelector<HTMLElement>(sel)?.textContent ?? null;
  return {
    v, el, text: () => el.textContent ?? "", items,
    shape: () => items().map((e) => [one(e, ".bookspaces-quotes-comment"), one(e, ".bookspaces-quotes-text"), one(e, ".bookspaces-quotes-source")]),
    input: () => el.querySelector<HTMLInputElement>(".bookspaces-quotes-filter")!,
  };
}

describe("Quotes row in the panel", () => {
  it("is one plain row below Tags and above Unsorted, drawing the divider only when alone", async () => {
    const app = await quoteVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "# W\n\n#tagged and **term**\n> q\n");
    const p = await mount(app, { root: "Guide" });
    const kids = [...bodyEl(p).children].map((c) => c.className);
    expect(kids.indexOf("bookspaces-quotes")).toBe(kids.indexOf("bookspaces-tags") + 1);
    expect(kids.indexOf("bookspaces-quotes")).toBeLessThan(kids.indexOf("bookspaces-unsorted"));
    expect(row(p, "Quotes").textContent).toBe("Quotes (3)");
    expect(q(p.el, ".bookspaces-quotes > .bookspaces-sep")).toBeNull();
    resetWorld();
    const alone = await mount(makeVault(), { root: "Guide" });
    expect(q(alone.el, ".bookspaces-quotes > .bookspaces-sep")).not.toBeNull();
  });

  it("is hidden when the option is off, and shows even for a book without quotes", async () => {
    expect(q((await mount(await quoteVault("bookspaceQuotes: false"), { root: "Guide" })).el, ".bookspaces-quotes")).toBeNull();
    resetWorld();
    expect(q((await mount(makeVault(), { root: "Guide" })).el, ".bookspaces-quotes")).not.toBeNull();
  });

  it("follows the panel filter: only when it matches 'quotes'", async () => {
    const p = await mount(await quoteVault(), { root: "Guide" });
    typeInto(filterInput(p), "quo");
    await settle();
    expect(q(p.el, ".bookspaces-quotes")).not.toBeNull();
    typeInto(filterInput(p), "zzz");
    await settle();
    expect(q(p.el, ".bookspaces-quotes")).toBeNull();
  });

  it("opens the Quotes page for the book, and is active while its page is the active view", async () => {
    const app = await quoteVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Quotes"));
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-quotes", state: { root: "Guide" }, active: true }]);
    const v = new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    await v.setState({ root: "Guide" });
    app.workspace.activeView = v;
    p.view.refresh?.();
    await settle();
    expect(row(p, "Quotes").classList.contains("is-active")).toBe(true);
  });
});

describe("Quotes view", () => {
  it("identifies itself with a plain icon string, and holds its book in the state", async () => {
    const g = await openView(await quoteVault(), "Guide");
    expect(g.v.getViewType()).toBe(VIEW_TYPE_QUOTES);
    expect(g.v.getDisplayText()).toBe("Quotes");
    expect(g.v.getIcon()).toBe("quote");
    expect(g.v.getState()).toEqual({ root: "Guide" });
  });

  it("lists every quote of the linked pages, flat, in navigation order with comment and source", async () => {
    const g = await openView(await quoteVault(), "Guide");
    expect(g.shape()).toEqual([
      ["Why it matters", "**Bold** quote with [[Basics]]", "Welcome"],
      ["Second thing", "basics quote", "Part One › Basics Live"],
      [null, "l1\nl2\nl3\nl4\nl5", "Part One › Basics Live"],
    ]);
  });

  it("comment is bold, omitted when blank; callouts, fenced code and unlisted pages are left out", async () => {
    const g = await openView(await quoteVault(), "Guide");
    const first = g.items()[0];
    expect(first.querySelector(".bookspaces-quotes-comment strong")?.textContent).toBe("Why it matters");
    expect(g.items()[2].querySelector(".bookspaces-quotes-comment")).toBeNull();
    expect(g.items()).toHaveLength(3);
    expect(g.text()).not.toContain("callout");
    expect(g.text()).not.toContain("fenced");
    expect(g.text()).not.toContain("unlisted");
  });

  it("renders the quote with MarkdownRenderer, using its page as the source path", async () => {
    await openView(await quoteVault(), "Guide");
    expect(MarkdownRenderer.calls.map((c) => c.sourcePath)).toEqual(["Guide/Intro.md", "Guide/Basics.md", "Guide/Basics.md"]);
    expect(MarkdownRenderer.calls[0].md).toBe("**Bold** quote with [[Basics]]");
  });

  it("filters by comment, quote text and source, and says so when nothing matches", async () => {
    const g = await openView(await quoteVault(), "Guide");
    const filter = async (s: string) => {
      typeInto(g.input(), s);
      await settle();
      return g.items().length;
    };
    expect(await filter("WHY IT")).toBe(1);
    expect(await filter("basics quote")).toBe(1);
    expect(await filter("part one")).toBe(2);
    expect(await filter("zzz")).toBe(0);
    expect(g.text()).toContain("No matches.");
    expect(await filter("")).toBe(3);
  });

  it("says so for a book without quotes, a missing book and a book with the option off", async () => {
    expect((await openView(makeVault(), "Guide")).text()).toContain("No quotes found in this book.");
    resetWorld();
    expect((await openView(await quoteVault(), "Nowhere")).text()).toContain("no longer available");
    resetWorld();
    expect((await openView(await quoteVault(), null)).text()).toContain("no longer available");
    resetWorld();
    expect((await openView(await quoteVault("bookspaceQuotes: false"), "Guide")).text()).toContain("turned off");
  });

  it("folds a long quote: clipped, a tap or the button unfolds and folds it again", async () => {
    const g = await openView(await quoteVault(), "Guide");
    const item = g.items()[2];
    const text = item.querySelector<HTMLElement>(".bookspaces-quotes-text")!;
    const more = item.querySelector<HTMLElement>(".bookspaces-quotes-more")!;
    expect(text.classList.contains("is-clamped")).toBe(true);
    expect(more.textContent).toBe("Show more");
    click(text);
    expect(text.classList.contains("is-clamped")).toBe(false);
    expect(more.textContent).toBe("Show less");
    expect(more.getAttribute("aria-expanded")).toBe("true");
    click(more);
    expect(text.classList.contains("is-clamped")).toBe(true);
    expect(g.items()[0].querySelector(".bookspaces-quotes-more")).toBeNull(); // a short quote has nothing to fold
    expect(g.items()[0].querySelector(".is-clamped")).toBeNull();
  });

  it("a click on a link in the quote opens the link and does not fold", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    const text = g.items()[2].querySelector<HTMLElement>(".bookspaces-quotes-text")!;
    text.innerHTML = '<a class="internal-link" data-href="Intro" href="Intro">Intro</a>';
    click(text.querySelector("a")!);
    expect(app.workspace.linksOpened).toEqual([{ link: "Intro", from: "Guide/Basics.md" }]);
    expect(text.classList.contains("is-clamped")).toBe(true);
  });

  it("clicking the source opens the page, selecting the quote in the editor", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    const text = "# Basics Live\n\n> [!note]\n> a callout\n\nSecond thing\n\n> basics quote\n\n" + LONG;
    const mv = new MarkdownView(file(app, "Guide/Basics.md"), "source", text);
    app.workspace.activeView = mv;
    click(g.items()[1].querySelector(".bookspaces-quotes-source")!);
    await settle();
    expect(app.workspace.opened).toEqual([file(app, "Guide/Basics.md")]);
    const from = text.indexOf("> basics quote");
    expect(app.workspace.openOpts[0].eState.line).toBe(7);
    expect(app.workspace.openOpts[0].eState.match.matches).toEqual([[from, from + "> basics quote".length]]);
    expect(mv.editor.selection).not.toBeNull();
  });

  it("a quote that was edited away opens the page at its old line", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    const path = "Guide/Intro.md";
    // the file changes on disk after the page was drawn, without an event
    (app.vault as unknown as { text: Map<string, string> }).text.set(path, "# Welcome\n\nnothing left\n");
    click(g.items()[0].querySelector(".bookspaces-quotes-source")!);
    await settle();
    expect(app.workspace.openOpts[0]).toEqual({ eState: { line: 3 } });
  });

  it("the source is keyboard reachable", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    const src = g.items()[0].querySelector<HTMLElement>(".bookspaces-quotes-source")!;
    expect(src.getAttribute("role")).toBe("link");
    src.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await settle();
    expect(app.workspace.opened).toHaveLength(1);
  });

  it("updates live on an edit, a rename and a delete, reading only the changed page", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    const reads = quotesIndexFor(app as never).reads;
    await app.vault.modify(file(app, "Guide/Advanced.md"), "# Advanced\n\nNew\n> fresh\n");
    await settle(600);
    expect(g.shape().slice(-1)[0]).toEqual(["New", "fresh", "Part One › Basics Live › Advanced"]);
    expect(quotesIndexFor(app as never).reads).toBe(reads + 1);
    await app.vault.delete(file(app, "Guide/Basics.md"));
    await settle(600);
    expect(g.text()).not.toContain("basics quote");
    await app.vault.process(file(app, "Guide/BOOKSPACE.md"), (t) => t.replace("bookspaceCollapsible: true", "bookspaceQuotes: false"));
    await settle(600);
    expect(g.text()).toContain("turned off");
  });

  it("keeps the typed filter and the DOM when a refresh changes nothing", async () => {
    const app = await quoteVault();
    const g = await openView(app, "Guide");
    typeInto(g.input(), "basics");
    await settle();
    const first = g.items()[0];
    await app.vault.modify(file(app, "Guide/Advanced.md"), "# Advanced\n\nchanged text\n");
    await settle(600);
    expect(g.input().value).toBe("basics");
    expect(g.items()[0]).toBe(first);
  });

  it("openQuotes opens (or reuses) the view for a book, in the main area", async () => {
    const app = await quoteVault();
    await openQuotes(app as never, "Guide");
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-quotes", state: { root: "Guide" }, active: true }]);
    setPlatform("phone");
    await openQuotes(app as never, "Guide");
    expect(app.workspace.leftSplit.collapsed).toBe(1);
  });
});

describe("shape guard (Obsidian's open() broke on a view once)", () => {
  const RESERVED = ["file", "source", "scope", "navigation", "icon", "app", "leaf", "containerEl", "contentEl", "headerEl", "titleEl", "actionsEl", "inlineTitleEl", "closeable", "hoverPopover", "load", "unload", "onload", "onunload", "open", "close", "onOpen", "onClose", "_loaded", "_children", "_events"];
  const BASE = ["app", "leaf", "contentEl", "containerEl", "refs"];
  it("has no own property named like an Obsidian view member, and no onload/onResize override", () => {
    const v = new QuotesView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    expect(Object.getOwnPropertyNames(v).filter((n) => !BASE.includes(n) && RESERVED.includes(n))).toEqual([]);
    for (const m of ["onload", "onResize"]) expect(Object.prototype.hasOwnProperty.call(QuotesView.prototype, m)).toBe(false);
  });

  it("defines no method that replaces an internal View method", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    expect(Object.getOwnPropertyNames(QuotesView.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
  });

  it("its own fields and methods are prefixed qt or are the standard view hooks", () => {
    const v = new QuotesView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    const hooks = ["getViewType", "getDisplayText", "getIcon", "getState", "setState", "onOpen", "onClose", "onPaneMenu", "constructor"];
    const own = [...Object.getOwnPropertyNames(QuotesView.prototype), ...Object.getOwnPropertyNames(v)];
    expect(own.filter((n) => !n.startsWith("qt") && !hooks.includes(n) && !BASE.includes(n))).toEqual([]);
  });
});

describe("styles", () => {
  const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
  const sources = ["quotesView.ts", "quotesPanel.ts"].map((f) => readFileSync(resolve(__dirname, "../../src/quotes", f), "utf8")).join("\n");

  it("every class the feature uses has a rule", () => {
    const classes = new Set([...sources.matchAll(/(?:bookspaces-quotes[a-z-]*|is-quotes-row)/g)].map((m) => m[0]));
    expect(classes.size).toBeGreaterThan(8);
    for (const c of classes) expect(css, c).toContain(`.${c}`);
    expect(css).toContain(".bookspaces-quotes-text.is-clamped");
  });

  it("has 44px targets on mobile for the filter, the button and the source", () => {
    for (const c of ["filter", "more", "source"]) expect(css).toMatch(new RegExp(`body\\.is-mobile \\.bookspaces-quotes-${c} \\{[^}]*min-height: 44px`));
  });
});
