// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import type { FakeApp } from "../helpers/fakeApp";
import { click, key } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { Menu, MarkdownRenderer, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { QuotesView } from "../../src/quotes/quotesView";
import { FlashcardsView, openFlashcards } from "../../src/flashcards";
import { cardFromQuote, quoteCardKey } from "../../src/flashcards/quotesSource";
import type { PageQuote } from "../../src/core/quotes";
import { seeded } from "./deck.test";

vi.mock("../../src/quotes", async (orig) => ({
  ...(await orig<typeof import("../../src/quotes")>()),
  openQuote: vi.fn(async () => {}),
}));
import { openQuote } from "../../src/quotes";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
  MarkdownRenderer.calls.length = 0;
});
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

async function vault(fm?: string): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  const set = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await set("Guide/Intro.md", "# Welcome\n\nWhy it matters\n> **Bold** quote\n");
  await set("Guide/Basics.md", "# Basics Live\n\n> bare quote\n");
  return app;
}

async function mount(app: FakeApp, state: unknown = { root: "Guide", source: "quotes" }) {
  const v = new FlashcardsView(new FakeLeaf(app) as unknown as WorkspaceLeaf, seeded(1));
  document.body.appendChild(v.contentEl);
  await v.setState(state);
  await v.onOpen();
  await settle(600);
  return v;
}
const $ = (v: FlashcardsView, sel: string) => v.contentEl.querySelector<HTMLElement>(sel);
const card = (v: FlashcardsView) => $(v, ".bookspaces-fc-card")!;
const back = (v: FlashcardsView) => $(v, ".bookspaces-fc-quote")!.textContent!;
const next = (v: FlashcardsView) => click($(v, '[aria-label="Next card"]')!);
/** Step forward until the card whose quote is `text` shows. */
function goTo(v: FlashcardsView, text: string): void {
  for (let i = 0; i < 5 && back(v) !== text; i++) next(v);
  expect(back(v)).toBe(text);
}

describe("cardFromQuote", () => {
  const q: PageQuote = { comment: "  Why  ", text: "a\nb", line: 3, start: 0, end: 1, path: "G/P.md", origin: "page", source: "Part › P" };
  it("front is the trimmed comment, back the quote, from its breadcrumb", () => {
    expect(cardFromQuote(q)).toEqual({ front: "Why", back: "a\nb", from: "Part › P", source: q });
  });
  it("a quote without a comment has an empty front", () => {
    expect(cardFromQuote({ ...q, comment: "" }).front).toBe("");
  });
  it("the key ignores the line, so a card survives edits above it", () => {
    expect(quoteCardKey(q)).toBe(quoteCardKey({ ...q, line: 40 } as PageQuote));
    expect(quoteCardKey(q)).not.toBe(quoteCardKey({ ...q, text: "c" } as PageQuote));
  });
});

describe("Flashcards from Quotes", () => {
  it("titles itself with the source and deals every quote once, rendering the back as Markdown", async () => {
    const v = await mount(await vault());
    expect(v.getDisplayText()).toBe("Flashcards · Quotes · Guide");
    expect(v.getState()).toEqual({ root: "Guide", source: "quotes", layout: { pages: 2, page1: ["comment"], page2: ["quote"] } });
    expect($(v, ".bookspaces-fc-count")!.textContent).toBe("1 / 2");
    expect(MarkdownRenderer.calls.map((c) => c.md)).toContain(back(v));
    expect(new Set([back(v), (next(v), back(v))])).toEqual(new Set(["**Bold** quote", "bare quote"]));
  });

  it("a quote with a comment has the comment as its front and flips to the quote and its page", async () => {
    const v = await mount(await vault());
    goTo(v, "**Bold** quote");
    expect($(v, ".bookspaces-fc-term")!.textContent).toBe("Why it matters");
    expect(card(v).classList.contains("is-flipped")).toBe(false);
    click(card(v));
    expect(card(v).classList.contains("is-flipped")).toBe(true);
    expect($(v, ".bookspaces-fc-from")!.textContent).toMatch(/^from .*Welcome$/);
  });

  it("the from line opens the quote in its page without flipping", async () => {
    const v = await mount(await vault());
    goTo(v, "**Bold** quote");
    click(card(v));
    click($(v, ".bookspaces-fc-from")!);
    expect(openQuote).toHaveBeenCalledTimes(1);
    expect((openQuote as any).mock.calls[0][1]).toBe("Guide/Intro.md");
    expect(card(v).classList.contains("is-flipped")).toBe(true);
  });

  it("a quote without a comment is only its back: no front face, already showing, and taps and keys do not flip it", async () => {
    const v = await mount(await vault());
    goTo(v, "bare quote");
    expect(card(v).classList.contains("bookspaces-fc-frontless")).toBe(true);
    expect($(v, ".bookspaces-fc-front")).toBeNull();
    expect($(v, ".bookspaces-fc-term")).toBeNull();
    expect($(v, ".bookspaces-fc-back")!.getAttribute("aria-hidden")).toBeNull();
    expect($(v, ".bookspaces-fc-from")!.textContent).toMatch(/^from .*Basics Live$/);
    click(card(v));
    key($(v, ".bookspaces-fc-page")!, " ");
    key($(v, ".bookspaces-fc-page")!, "Enter");
    expect(card(v).classList.contains("is-flipped")).toBe(false);
    expect(back(v)).toBe("bare quote");
  });

  it("counter, wrap, arrows and Shuffle work across front-less and ordinary cards", async () => {
    const v = await mount(await vault());
    const count = () => $(v, ".bookspaces-fc-count")!.textContent;
    key($(v, ".bookspaces-fc-page")!, "ArrowRight");
    expect(count()).toBe("2 / 2");
    key($(v, ".bookspaces-fc-page")!, "ArrowRight");
    expect(count()).toBe("1 / 2");
    key($(v, ".bookspaces-fc-page")!, "ArrowLeft");
    expect(count()).toBe("2 / 2");
    click($(v, ".bookspaces-fc-shuffle")!);
    expect(count()).toBe("1 / 2");
  });

  it("says so when the book has no quotes, or quotes are off", async () => {
    const empty = makeVault();
    expect((await mount(empty)).contentEl.textContent).toBe("This book has no quotes yet.");
    const off = await mount(await vault("bookspaceQuotes: false"));
    expect(off.contentEl.textContent).toBe("Quotes are turned off for this book.");
  });

  it("drops a card whose quote was deleted from its page", async () => {
    const app = await vault();
    const v = await mount(app);
    await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics Live\n\nnothing\n");
    await settle(600);
    expect($(v, ".bookspaces-fc-count")!.textContent).toBe("1 / 1");
    expect(back(v)).toBe("**Bold** quote");
  });
});

describe("state and restore for both sources", () => {
  it("a saved Quotes state restores as Quotes, a saved Glossary state as the Glossary", async () => {
    const app = await vault();
    const q = await mount(app);
    const saved = q.getState();
    const again = await mount(app, saved);
    expect(again.getState()).toEqual({ root: "Guide", source: "quotes", layout: { pages: 2, page1: ["comment"], page2: ["quote"] } });
    expect(again.getDisplayText()).toBe("Flashcards · Quotes · Guide");
    const g = await mount(app, { root: "Guide", source: "glossary" });
    expect(g.getDisplayText()).toBe("Flashcards · Glossary · Guide");
    const old = await mount(app, { root: "Guide" });
    expect(old.getState()).toEqual({ root: "Guide", source: "glossary", layout: { pages: 2, page1: ["term"], page2: ["definition"] } });
    expect(await mount(app, { root: "Guide", source: "bogus" })).toBeTruthy();
  });

  it("the same tab switches source when given a new state", async () => {
    const v = await mount(await vault());
    await v.setState({ root: "Guide", source: "glossary" });
    await settle(600);
    expect(v.getState().source).toBe("glossary");
    expect(v.getDisplayText()).toBe("Flashcards · Glossary · Guide");
  });

  it("openFlashcards passes the source along", async () => {
    const app = await vault();
    await openFlashcards(app as never, "Guide", "quotes");
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-flashcards", state: { root: "Guide", source: "quotes" }, active: true }]);
  });
});

describe("Quotes page ••• menu", () => {
  const view = (app = makeVault()) => new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  it("keeps the standard items, then adds Flashcards with the layers icon", async () => {
    const v = view();
    await v.setState({ root: "Guide" });
    const menu = new Menu();
    v.onPaneMenu(menu as never, "more-options");
    expect(menu.titles).toEqual(["Standard pane item", "Flashcards"]);
    expect(menu.find("Flashcards").icon).toBe("layers");
  });
  it("choosing it asks how the cards look first: nothing opens until Start (see flashcardsModal.test.ts)", async () => {
    const app = makeVault();
    const v = view(app);
    await v.setState({ root: "Notes" });
    const menu = new Menu();
    v.onPaneMenu(menu as never, "tab-header");
    menu.click("Flashcards");
    await settle();
    expect(app.workspace.viewStates).toEqual([]);
  });
  it("adds nothing without a book", () => {
    const menu = new Menu();
    view().onPaneMenu(menu as never, "more-options");
    expect(menu.titles).toEqual(["Standard pane item"]);
  });
});

describe("styles", () => {
  it("every fc class used by the sources has a rule", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    const src = ["quotesSource.ts", "flashcardsView.ts"].map((f) => readFileSync(resolve(__dirname, "../../src/flashcards", f), "utf8")).join("");
    for (const c of new Set([...src.matchAll(/bookspaces-fc-[a-z-]+/g)].map((m) => m[0]))) expect(css, c).toContain(`.${c}`);
    expect(css).toMatch(/\.bookspaces-fc-quote \{[^}]*font-style: italic/);
  });
});
