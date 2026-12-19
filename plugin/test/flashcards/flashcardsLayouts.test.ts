// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import type { FakeApp } from "../helpers/fakeApp";
import { click, key } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { MarkdownRenderer, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { seeded } from "./deck.test";
import { FlashcardsView } from "../../src/flashcards";
import { cleanLayout, defaultLayout, type FlashcardLayout, type FlashcardSourceId } from "../../src/core/flashcardFields";
import { cardFromQuote } from "../../src/flashcards/quotesSource";
import { glossarySource } from "../../src/flashcards/glossarySource";
import { quotesSource } from "../../src/flashcards/quotesSource";
import { conceptsSource } from "../../src/flashcards/conceptsSource";
import { loadBooks } from "../../src/vault/books";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
  MarkdownRenderer.calls.length = 0;
});
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const CFILE = "Guide/BOOKSPACE_CONCEPTS.md";

async function vault(): Promise<FakeApp> {
  const app = makeVault();
  const w = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await w(
    "Guide/Intro.md",
    "---\ntitle: Welcome page\n---\n# Welcome\n\n## Caching\n\nA **cache** is fast storage.\n\n```\n# not a heading\n```\n\n**Scope**\n\n### Quotes\n\nWhy it matters #deen #a/b\n> **Bold** quote\n>\n> — Surah 2\n\n---\n\n> bare quote\n",
  );
  await w("Guide/Basics.md", "# Basics Live\n\nA **load balancer** spreads work.\n");
  await w("Guide/Extra.md", "Plain page.\n\n**Apple** / **Fruit** — A fruit a day.\n");
  app.vault.seed(CFILE, "# My concepts\n\n- **Key** / **Lock** — a secret\n- **Alpha** — first letter\n- **Beta**\n");
  return app;
}

async function mount(app: FakeApp, source: FlashcardSourceId, layout?: unknown) {
  const v = new FlashcardsView(new FakeLeaf(app) as unknown as WorkspaceLeaf, seeded(1));
  document.body.appendChild(v.contentEl);
  await v.setState({ root: "Guide", source, ...(layout === undefined ? {} : { layout }) });
  await v.onOpen();
  await settle(600);
  return v;
}
const $ = (v: FlashcardsView, sel: string) => v.contentEl.querySelector<HTMLElement>(sel);
const count = (v: FlashcardsView) => Number($(v, ".bookspaces-fc-count")!.textContent!.split(" / ")[1]);
const next = (v: FlashcardsView) => click($(v, '[aria-label="Next card"]')!);
const card = (v: FlashcardsView) => $(v, ".bookspaces-fc-card")!;
const flipped = (v: FlashcardsView) => card(v).classList.contains("is-flipped");
/** The fields of a face, as `field=text`. */
const face = (v: FlashcardsView, sel: string) => [...v.contentEl.querySelectorAll<HTMLElement>(`${sel} .bookspaces-fc-field`)].map((e) => `${e.dataset.field}=${e.textContent}`);
const front = (v: FlashcardsView) => face(v, ".bookspaces-fc-front");
const back = (v: FlashcardsView) => face(v, ".bookspaces-fc-back");
const frontless = (v: FlashcardsView) => card(v).classList.contains("bookspaces-fc-frontless");
/** Step forward until a card whose first listed field text equals `first` shows. */
function goTo(v: FlashcardsView, pick: () => string, want: string): void {
  for (let i = 0; i < count(v) + 1 && pick() !== want; i++) next(v);
  expect(pick()).toBe(want);
}
const termOf = (v: FlashcardsView) => $(v, ".bookspaces-fc-term")?.textContent ?? "";

describe("default layouts reproduce today's cards", () => {
  it("Glossary: term in front, the sentence behind (term in bold), the from line, the also line above", async () => {
    const v = await mount(await vault(), "glossary");
    goTo(v, () => termOf(v), "cache");
    expect(frontless(v)).toBe(false);
    expect(front(v)).toEqual(["term=cache"]);
    expect(back(v)).toEqual(["definition=A cache is fast storage."]);
    expect($(v, ".bookspaces-fc-back .bookspaces-fc-text strong")!.textContent).toBe("cache");
    expect($(v, ".bookspaces-fc-from")!.textContent).toBe("from Welcome page");
    goTo(v, () => termOf(v), "Apple");
    expect(back(v)).toEqual(["definition=also: FruitA fruit a day."]); // the also line, then the definition
    expect($(v, ".bookspaces-fc-back .bookspaces-fc-also")!.textContent).toBe("also: Fruit");
  });
  it("Glossary: a lone term still flips to a back with only the from line", async () => {
    const v = await mount(await vault(), "glossary");
    goTo(v, () => termOf(v), "Scope");
    expect(frontless(v)).toBe(false);
    click(card(v));
    expect(flipped(v)).toBe(true);
    expect(back(v)).toEqual([]);
    expect($(v, ".bookspaces-fc-from")!.textContent).toBe("from Welcome page");
  });
  it("Quotes: the comment in front, the quote and its reference behind; a quote without a comment is only its back", async () => {
    const v = await mount(await vault(), "quotes");
    expect(count(v)).toBe(2);
    goTo(v, () => termOf(v), "Why it matters #deen #a/b");
    expect(front(v)).toEqual(["comment=Why it matters #deen #a/b"]);
    expect(back(v)).toEqual(["quote=**Bold** quote— Surah 2"]);
    expect($(v, ".bookspaces-fc-quote-ref")!.textContent).toBe("— Surah 2");
    click(card(v));
    expect(flipped(v)).toBe(true);
    next(v);
    expect(frontless(v)).toBe(true);
    expect(back(v)).toEqual(["quote=bare quote"]);
    click(card(v));
    expect(flipped(v)).toBe(false);
    key($(v, ".bookspaces-fc-page")!, " ");
    expect(flipped(v)).toBe(false);
  });
  it("Concepts: term, then the definition rendered as Markdown with the also line", async () => {
    const v = await mount(await vault(), "concepts");
    goTo(v, () => termOf(v), "Key");
    expect(front(v)).toEqual(["term=Key"]);
    expect(back(v)).toEqual(["definition=also: Locka secret"]);
    expect(MarkdownRenderer.calls.map((c) => c.md)).toContain("a secret");
    goTo(v, () => termOf(v), "Beta");
    click(card(v));
    expect(back(v)).toEqual([]);
  });
  it("a state without a layout, with junk, or with an impossible one uses the defaults", async () => {
    const app = await vault();
    for (const raw of [undefined, null, 7, { pages: 2, page1: [], page2: [] }, { pages: 9 }, { pages: 2, page1: ["comment"], page2: ["quote"] }]) {
      const v = await mount(app, "glossary", raw);
      expect(v.getState().layout).toEqual(defaultLayout("glossary"));
    }
  });
});

describe("custom layouts", () => {
  it("fields stack in table order, not tick order, each in its own element", async () => {
    const v = await mount(await vault(), "glossary", { pages: 2, page1: ["pageTitle", "term"], page2: ["heading", "definition", "term"] });
    goTo(v, () => termOf(v), "cache");
    expect(front(v)).toEqual(["term=cache", "pageTitle=Welcome page"]);
    expect(back(v)).toEqual(["term=cache", "definition=A cache is fast storage.", "heading=Caching"]);
  });
  it("styles each kind: term large, heading and page title muted small, tags as small text", async () => {
    const v = await mount(await vault(), "glossary", { pages: 1, page1: ["term", "definition", "heading", "pageTitle"] });
    goTo(v, () => termOf(v), "cache");
    expect($(v, ".bookspaces-fc-term")).not.toBeNull();
    expect($(v, ".bookspaces-fc-meta.bookspaces-fc-heading")!.textContent).toBe("Caching");
    expect($(v, ".bookspaces-fc-meta.bookspaces-fc-pagetitle")!.textContent).toBe("Welcome page");
    const q = await mount(await vault(), "quotes", { pages: 1, page1: ["tags"] });
    expect($(q, ".bookspaces-fc-meta.bookspaces-fc-tags")).not.toBeNull();
  });
  it("one page: a single face, no flip, and the controls still work", async () => {
    const v = await mount(await vault(), "glossary", { pages: 1, page1: ["term", "definition"] });
    goTo(v, () => termOf(v), "cache");
    expect(frontless(v)).toBe(true);
    expect($(v, ".bookspaces-fc-front")).toBeNull();
    expect(back(v)).toEqual(["term=cache", "definition=A cache is fast storage."]);
    click(card(v));
    expect(flipped(v)).toBe(false);
    key($(v, ".bookspaces-fc-page")!, " ");
    expect(flipped(v)).toBe(false);
    expect($(v, ".bookspaces-fc-from")).not.toBeNull();
    const n = count(v);
    const was = termOf(v);
    key($(v, ".bookspaces-fc-page")!, "ArrowRight");
    expect($(v, ".bookspaces-fc-count")!.textContent).toMatch(new RegExp(`/ ${n}$`));
    expect(termOf(v)).not.toBe(was);
    click($(v, ".bookspaces-fc-shuffle")!);
    expect($(v, ".bookspaces-fc-count")!.textContent).toBe(`1 / ${n}`);
  });
  it("a field on both pages shows on both", async () => {
    const v = await mount(await vault(), "glossary", { pages: 2, page1: ["term", "definition"], page2: ["definition"] });
    goTo(v, () => termOf(v), "cache");
    expect(front(v)).toEqual(["term=cache", "definition=A cache is fast storage."]);
    expect(back(v)).toEqual(["definition=A cache is fast storage."]);
  });
  it("an empty front page falls back to the back alone, with no flip", async () => {
    const v = await mount(await vault(), "quotes", { pages: 2, page1: ["comment", "reference"], page2: ["quote"] });
    next(v);
    for (let i = 0; i < 2; i++, next(v)) {
      if (back(v).some((s) => s.includes("bare quote"))) break;
    }
    expect(frontless(v)).toBe(true);
    expect(back(v)).toEqual(["quote=bare quote"]);
  });
  it("empty fields are skipped on a face", async () => {
    const v = await mount(await vault(), "glossary", { pages: 2, page1: ["term", "aliases"], page2: ["definition"] });
    goTo(v, () => termOf(v), "cache");
    expect(front(v)).toEqual(["term=cache"]); // no aliases on this card
    goTo(v, () => termOf(v), "Apple");
    expect(front(v)).toEqual(["term=Apple", "aliases=also: Fruit"]);
  });
  it("the Also known as field replaces the automatic also line above the definition", async () => {
    const v = await mount(await vault(), "glossary", { pages: 2, page1: ["term", "aliases"], page2: ["definition"] });
    goTo(v, () => termOf(v), "Apple");
    expect(back(v)).toEqual(["definition=A fruit a day."]);
    expect($(v, ".bookspaces-fc-back .bookspaces-fc-also")).toBeNull();
    const d = await mount(await vault(), "glossary", { pages: 2, page1: ["term"], page2: ["definition"] });
    goTo(d, () => termOf(d), "Apple");
    expect($(d, ".bookspaces-fc-back .bookspaces-fc-also")).not.toBeNull();
  });
  it("Glossary nearest heading and page title; no heading above gives an empty (skipped) field", async () => {
    const v = await mount(await vault(), "glossary", { pages: 1, page1: ["term", "heading", "pageTitle"] });
    goTo(v, () => termOf(v), "Scope");
    expect(back(v)).toEqual(["term=Scope", "heading=Caching", "pageTitle=Welcome page"]); // the fence's "# not a heading" is ignored
    goTo(v, () => termOf(v), "Apple");
    expect(back(v)).toEqual(["term=Apple", "pageTitle=Extra"]);
  });
  it("Quotes: quote with its reference, reference as its own field, tags, heading, page title", async () => {
    const v = await mount(await vault(), "quotes", { pages: 1, page1: ["quote", "reference", "tags", "heading", "pageTitle"] });
    for (let i = 0; i < 2 && !back(v).some((s) => s.startsWith("tags")); i++) next(v);
    expect(back(v)).toEqual(["quote=**Bold** quote", "reference=— Surah 2", "tags=#deen #a/b", "heading=Quotes", "pageTitle=Welcome page"]);
    expect(v.contentEl.querySelectorAll(".bookspaces-fc-quote-ref")).toHaveLength(1); // not drawn twice
    next(v);
    expect(back(v)).toEqual(["quote=bare quote", "heading=Quotes", "pageTitle=Welcome page"]);
  });
  it("Quotes: the reference stays with the quote when the reference field is on the other page", async () => {
    const v = await mount(await vault(), "quotes", { pages: 2, page1: ["reference"], page2: ["quote"] });
    for (let i = 0; i < 2 && !front(v).length; i++) next(v);
    expect(front(v)).toEqual(["reference=— Surah 2"]);
    expect($(v, ".bookspaces-fc-back .bookspaces-fc-quote-ref")!.textContent).toBe("— Surah 2");
  });
  it("Concepts: term, definition and Also known as", async () => {
    const v = await mount(await vault(), "concepts", { pages: 2, page1: ["term", "aliases"], page2: ["definition"] });
    goTo(v, () => termOf(v), "Key");
    expect(front(v)).toEqual(["term=Key", "aliases=also: Lock"]);
    expect(back(v)).toEqual(["definition=a secret"]);
  });
  it("a lone Concept with the definition ticked still flips to its from line only", async () => {
    const v = await mount(await vault(), "concepts", { pages: 2, page1: ["term"], page2: ["definition", "aliases"] });
    goTo(v, () => termOf(v), "Beta");
    expect(frontless(v)).toBe(false);
    expect(back(v)).toEqual([]);
  });
  it("keeps the layout in the view state, and a restored view shows the same cards", async () => {
    const app = await vault();
    const layout: FlashcardLayout = { pages: 1, page1: ["term", "pageTitle"], page2: [] };
    const v = await mount(app, "glossary", layout);
    expect(v.getState()).toEqual({ root: "Guide", source: "glossary", layout });
    const restored = await mount(app, "glossary", v.getState().layout);
    goTo(restored, () => termOf(restored), "cache");
    expect(back(restored)).toEqual(["term=cache", "pageTitle=Welcome page"]);
    expect(frontless(restored)).toBe(true);
  });
  it("switching source in one tab cleans the layout for the new source", async () => {
    const app = await vault();
    const v = await mount(app, "glossary", { pages: 1, page1: ["term", "pageTitle"], page2: [] });
    await v.setState({ root: "Guide", source: "concepts", layout: { pages: 1, page1: ["term", "pageTitle"], page2: [] } });
    expect(v.getState().layout).toEqual({ pages: 1, page1: ["term"], page2: [] });
  });
});

describe("source field reading", () => {
  it("every source answers every field (an empty string when it does not have it)", async () => {
    const app = await vault();
    const books = await loadBooks(app as never);
    const loaded = books.find((b) => b.root === "Guide")!;
    const all = ["term", "definition", "aliases", "heading", "pageTitle", "quote", "comment", "reference", "tags"] as const;
    for (const mk of [glossarySource, quotesSource, conceptsSource]) {
      const src = mk(app as never);
      await src.load(loaded, books, defaultLayout(src.id));
      await settle(400);
      const { cards } = await src.load(loaded, books, { pages: 1, page1: [...all], page2: [] });
      expect(cards.length).toBeGreaterThan(0);
      for (const c of cards) for (const f of all) expect(typeof src.fieldText(c, f, defaultLayout(src.id))).toBe("string");
    }
  });
  it("quotes: heading only on cards of page quotes, set on the card when present", () => {
    const q = { comment: "", text: "t", line: 1, start: 0, end: 1, path: "G/P.md", origin: "page", source: "P", heading: "H" } as never;
    expect(cardFromQuote(q).heading).toBe("H");
    expect("heading" in cardFromQuote({ ...(q as object), heading: undefined } as never)).toBe(false);
  });
  it("cleanLayout accepts what the view puts in the state", async () => {
    const v = await mount(await vault(), "quotes");
    expect(cleanLayout("quotes", v.getState().layout)).toEqual(defaultLayout("quotes"));
  });
});
