// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TFile, WorkspaceLeaf } from "obsidian";
import type { FakeApp } from "../helpers/fakeApp";
import { click, key } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { WorkspaceLeaf as FakeLeaf, setPlatform } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { seeded } from "./deck.test";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossaryEntry: vi.fn(async () => {}),
}));
import { openGlossaryEntry } from "../../src/glossary";
import { FlashcardsView } from "../../src/flashcards/flashcardsView";
import { VIEW_TYPE_FLASHCARDS, openFlashcards } from "../../src/flashcards";
import { shuffle } from "../../src/flashcards/deck";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
});
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
/** The glossary order of the vault below: Apple, cache, load balancer, Scope. */
const SORTED = ["Apple", "cache", "load balancer", "Scope"];

async function vault(fm?: string): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  const w = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await w("Guide/Intro.md", "# Welcome\n\nA **cache** is fast storage.\n\n**Scope**\n");
  await w("Guide/Basics.md", "# Basics Live\n\nA **load balancer** spreads work.\n");
  await w("Guide/Extra.md", "# Extra page\n\nAn **Apple** a day.\n");
  return app;
}

async function mountView(app: FakeApp, o: { root?: string | null; seed?: number; settleMs?: number } = {}) {
  const v = new FlashcardsView(new FakeLeaf(app) as unknown as WorkspaceLeaf, seeded(o.seed ?? 1));
  document.body.appendChild(v.contentEl);
  if (o.root !== null) await v.setState({ root: o.root ?? "Guide" });
  await v.onOpen();
  await settle(o.settleMs ?? 600);
  return v;
}

const $ = (v: FlashcardsView, sel: string) => v.contentEl.querySelector<HTMLElement>(sel)!;
const term = (v: FlashcardsView) => $(v, ".bookspaces-fc-term").textContent!;
const count = (v: FlashcardsView) => $(v, ".bookspaces-fc-count").textContent;
const card = (v: FlashcardsView) => $(v, ".bookspaces-fc-card");
const flipped = (v: FlashcardsView) => card(v).classList.contains("is-flipped");
const btn = (v: FlashcardsView, label: string) => $(v, `[aria-label="${label}"]`);
/** The terms in deck order, walking forward once. */
function walk(v: FlashcardsView): string[] {
  const n = Number(count(v)!.split(" / ")[1]);
  return Array.from({ length: n }, () => {
    const t = term(v);
    click(btn(v, "Next card"));
    return t;
  });
}

describe("Flashcards view", () => {
  it("identifies itself with a plain icon string and 'Flashcards · Glossary · book' as its title", async () => {
    const v = await mountView(await vault());
    expect(v.getViewType()).toBe("bookspaces-flashcards");
    expect(v.getViewType()).toBe(VIEW_TYPE_FLASHCARDS);
    expect(v.getDisplayText()).toBe("Flashcards · Glossary · Guide");
    expect(typeof v.getIcon()).toBe("string");
  });

  it("is called plain Flashcards before it knows its book", () => {
    const v = new FlashcardsView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    expect(v.getDisplayText()).toBe("Flashcards");
  });

  it("deals every glossary line once, in the shuffled order of the generator", async () => {
    const v = await mountView(await vault(), { seed: 5 });
    expect(walk(v)).toEqual(shuffle(SORTED, seeded(5)));
  });

  it("starts at 1 / 4 with the front showing only the term, large and centred", async () => {
    const v = await mountView(await vault());
    expect(count(v)).toBe("1 / 4");
    expect(SORTED).toContain(term(v));
    expect($(v, ".bookspaces-fc-front").textContent).toBe(term(v));
    expect(flipped(v)).toBe(false);
  });

  it("is a focusable button-like card that announces flips", async () => {
    const v = await mountView(await vault());
    const c = card(v);
    expect(c.getAttribute("role")).toBe("button");
    expect(c.getAttribute("tabindex")).toBe("0");
    expect(c.getAttribute("aria-label")).toBe("Flip card");
    expect(c.getAttribute("aria-pressed")).toBe("false");
    expect($(v, ".bookspaces-fc-inner").getAttribute("aria-live")).toBe("polite");
    click(c);
    expect(c.getAttribute("aria-pressed")).toBe("true");
    expect($(v, ".bookspaces-fc-front").getAttribute("aria-hidden")).toBe("true");
    expect($(v, ".bookspaces-fc-back").getAttribute("aria-hidden")).toBe("false");
    expect($(v, ".bookspaces-fc-from").getAttribute("tabindex")).toBe("0");
  });

  it("a click flips the card; the back is the sentence with the term in bold, plus a from line", async () => {
    const v = await mountView(await vault());
    for (let i = 0; i < 4; i++) {
      if (term(v) === "cache") break;
      click(btn(v, "Next card"));
    }
    click(card(v));
    expect(flipped(v)).toBe(true);
    expect($(v, ".bookspaces-fc-text").textContent).toBe("A cache is fast storage.");
    expect($(v, ".bookspaces-fc-text strong").textContent).toBe("cache");
    expect($(v, ".bookspaces-fc-from").textContent).toBe("from Welcome");
    click(card(v));
    expect(flipped(v)).toBe(false);
  });

  it("a lone term has an empty definition but still the from line", async () => {
    const v = await mountView(await vault());
    for (let i = 0; i < 4 && term(v) !== "Scope"; i++) click(btn(v, "Next card"));
    click(card(v));
    expect($(v, ".bookspaces-fc-text").textContent).toBe("");
    expect($(v, ".bookspaces-fc-from").textContent).toBe("from Welcome");
  });

  it("the from line opens that term's page and does not flip the card", async () => {
    const app = await vault();
    const v = await mountView(app);
    const shown = term(v);
    click(card(v));
    click($(v, ".bookspaces-fc-from"));
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
    const [calledApp, entry] = vi.mocked(openGlossaryEntry).mock.calls[0];
    expect(calledApp).toBe(app);
    expect(entry.term).toBe(shown);
    expect(flipped(v)).toBe(true);
  });

  it("moving to another card shows its front", async () => {
    const v = await mountView(await vault());
    click(card(v));
    click(btn(v, "Next card"));
    expect(flipped(v)).toBe(false);
    expect(count(v)).toBe("2 / 4");
  });
});

describe("navigation", () => {
  it("next and previous wrap around, and the counter follows", async () => {
    const v = await mountView(await vault());
    const first = term(v);
    click(btn(v, "Previous card"));
    expect(count(v)).toBe("4 / 4");
    click(btn(v, "Next card"));
    expect(count(v)).toBe("1 / 4");
    expect(term(v)).toBe(first);
    for (let i = 0; i < 3; i++) click(btn(v, "Next card"));
    click(btn(v, "Next card"));
    expect(count(v)).toBe("1 / 4");
  });

  it("Shuffle reshuffles and starts from the first card, face up", async () => {
    const v = await mountView(await vault(), { seed: 2 });
    const before = walk(v);
    click(btn(v, "Next card"));
    click(card(v));
    click(btn(v, "Shuffle"));
    expect(count(v)).toBe("1 / 4");
    expect(flipped(v)).toBe(false);
    const after = walk(v);
    expect([...after].sort()).toEqual([...before].sort());
    expect(after).not.toEqual(before);
  });

  it("opening again (same state) shuffles again", async () => {
    const v = await mountView(await vault(), { seed: 4 });
    const first = walk(v);
    await v.setState({ root: "Guide" });
    await settle(600);
    expect(count(v)).toBe("1 / 4");
    expect([...walk(v)].sort()).toEqual([...first].sort());
  });

  it("buttons: labels, icons, and a 44px rule on mobile in the styles", async () => {
    const v = await mountView(await vault());
    expect(btn(v, "Previous card").getAttribute("data-icon")).toBe("chevron-left");
    expect(btn(v, "Next card").getAttribute("data-icon")).toBe("chevron-right");
    expect(v.contentEl.querySelector(".bookspaces-fc-shuffle-icon")!.getAttribute("data-icon")).toBe("shuffle");
    const nav = $(v, ".bookspaces-fc-nav");
    expect([...nav.children].map((c) => c.className)).toEqual(["bookspaces-fc-btn", "bookspaces-fc-count", "bookspaces-fc-btn"]);
  });
});

describe("keyboard", () => {
  it("arrows move, Space and Enter flip and prevent the page from scrolling", async () => {
    const v = await mountView(await vault());
    const c = card(v);
    key(c, "ArrowRight");
    expect(count(v)).toBe("2 / 4");
    key(card(v), "ArrowLeft");
    key(card(v), "ArrowLeft");
    expect(count(v)).toBe("4 / 4");
    const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    card(v).dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(flipped(v)).toBe(true);
    key(card(v), "Enter");
    expect(flipped(v)).toBe(false);
  });

  it("does nothing while an input is focused, or with a modifier", async () => {
    const v = await mountView(await vault());
    const input = document.createElement("input");
    $(v, ".bookspaces-fc-page").appendChild(input);
    key(input, "ArrowRight");
    key(input, " ");
    expect(count(v)).toBe("1 / 4");
    expect(flipped(v)).toBe(false);
    card(v).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", metaKey: true, bubbles: true }));
    expect(count(v)).toBe("1 / 4");
  });

  it("leaves Enter and Space to a focused button (they click it)", async () => {
    const v = await mountView(await vault());
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    btn(v, "Next card").dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(flipped(v)).toBe(false);
    click(card(v));
    $(v, ".bookspaces-fc-from").dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    expect(flipped(v)).toBe(true);
  });

  it("keeps the keyboard working: the new card takes the focus the old one had", async () => {
    const v = await mountView(await vault());
    card(v).focus();
    key(card(v), "ArrowRight");
    expect(document.activeElement).toBe(card(v));
  });
});

describe("states", () => {
  it("shows Loading… while the glossary is scanned, then builds the deck", async () => {
    const v = await mountView(await vault(), { settleMs: 0 });
    expect(v.contentEl.textContent).toBe("Loading…");
    await settle(600);
    expect(count(v)).toBe("1 / 4");
  });

  it("says so when the book has no glossary terms", async () => {
    const v = await mountView(makeVault());
    expect(v.contentEl.textContent).toBe("This book has no glossary terms yet.");
  });

  it("says so when the glossary is off, or the book is gone", async () => {
    expect((await mountView(await vault("bookspaceGlossary: false"))).contentEl.textContent).toBe("The glossary is turned off for this book.");
    expect((await mountView(await vault(), { root: "Nowhere" })).contentEl.textContent).toBe("This book is no longer available.");
  });

  it("a later change to the glossary does not reorder or add cards", async () => {
    const app = await vault();
    const v = await mountView(app, { seed: 9 });
    const order = shuffle(SORTED, seeded(9));
    await app.vault.modify(file(app, "Guide/After.md"), "A **brand new** thing.\n");
    await settle(600);
    expect(walk(v)).toEqual(order);
    expect(count(v)).toBe("1 / 4");
  });

  it("moves on to the next card when the card on show disappears", async () => {
    const app = await vault();
    const v = await mountView(app, { seed: 7 }); // deck: load balancer, cache, Scope, Apple
    expect(term(v)).toBe("load balancer");
    await app.vault.modify(file(app, "Guide/Basics.md"), "plain\n");
    await settle(600);
    expect(term(v)).toBe("cache");
    expect(count(v)).toBe("1 / 3");
  });

  it("drops a card whose term is gone, without reordering the rest or flipping the one on show", async () => {
    const app = await vault();
    const v = await mountView(app, { seed: 9 });
    const order = shuffle(SORTED, seeded(9));
    click(btn(v, "Next card"));
    click(card(v));
    const gone = order.find((t, i) => i !== 1 && t !== "Scope" && t !== "cache")!; // not the one on show
    const page = { Apple: "Guide/Extra.md", "load balancer": "Guide/Basics.md" }[gone]!;
    await app.vault.modify(file(app, page), "Nothing bold now.\n");
    await settle(600);
    expect(count(v)).toMatch(/ \/ 3$/);
    expect(term(v)).toBe(order[1]);
    expect(flipped(v)).toBe(true);
    click(btn(v, "Previous card")); // back to the first card, then once round
    expect(walk(v)).toEqual(order.filter((t) => t !== gone));
  });

  it("ends with the empty message when every term is gone", async () => {
    const app = await vault();
    const v = await mountView(app, { seed: 9 });
    await app.vault.modify(file(app, "Guide/Intro.md"), "plain\n");
    await app.vault.modify(file(app, "Guide/Basics.md"), "plain\n");
    await app.vault.modify(file(app, "Guide/Extra.md"), "plain\n");
    await settle(600);
    expect(v.contentEl.textContent).toBe("This book has no glossary terms yet.");
  });

  it("includes terms defined by the user's definition patterns", async () => {
    const app = await vault();
    await app.vault.modify(file(app, "Guide/Basics.md"), "A line **gateway** — the front door.\n");
    const v = await mountView(app);
    for (let i = 0; i < 4 && term(v) !== "gateway"; i++) click(btn(v, "Next card"));
    click(card(v));
    expect($(v, ".bookspaces-fc-text").textContent).toBe("the front door.");
  });
});

describe("state and restore", () => {
  it("getState keeps the book root and the source; setState before or after onOpen both work", async () => {
    const app = await vault();
    const v = await mountView(app);
    expect(v.getState()).toEqual({ root: "Guide", source: "glossary", layout: { pages: 2, page1: ["term"], page2: ["definition"] } });
    const restored = await mountView(app, { root: null });
    expect(restored.contentEl.textContent).toBe("This book is no longer available.");
    await restored.setState(v.getState());
    await settle(600);
    expect(count(restored)).toBe("1 / 4");
    expect(restored.getDisplayText()).toBe("Flashcards · Glossary · Guide");
    await restored.setState(null);
    expect(restored.getState()).toEqual({ root: null, source: "glossary", layout: { pages: 2, page1: ["term"], page2: ["definition"] } });
  });

  it("a state saved before there was a source (just the root) restores as the Glossary", async () => {
    const restored = await mountView(await vault(), { root: null });
    await restored.setState({ root: "Guide" });
    await settle(600);
    expect(count(restored)).toBe("1 / 4");
    expect(restored.getState()).toEqual({ root: "Guide", source: "glossary", layout: { pages: 2, page1: ["term"], page2: ["definition"] } });
  });

  it("onOpen is idempotent: calling it again leaves one card and one set of buttons", async () => {
    const v = await mountView(await vault());
    await v.onOpen();
    await settle(600);
    expect(v.contentEl.querySelectorAll(".bookspaces-fc-card")).toHaveLength(1);
    expect(v.contentEl.querySelectorAll(".bookspaces-fc-nav")).toHaveLength(1);
  });

  it("does not focus the card on a phone (no keyboard raised, no jump)", async () => {
    setPlatform("phone");
    const v = await mountView(await vault());
    expect(document.activeElement).not.toBe(card(v));
  });

  it("openFlashcards opens (or reuses) the view for a book, in the main area", async () => {
    const app = await vault();
    await openFlashcards(app as never, "Guide");
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-flashcards", state: { root: "Guide", source: "glossary" }, active: true }]);
  });
});

describe("shape guard (Obsidian's open() broke on a view once)", () => {
  const RESERVED = ["file", "source", "scope", "navigation", "icon", "app", "leaf", "containerEl", "contentEl", "headerEl", "titleEl", "actionsEl", "inlineTitleEl", "closeable", "hoverPopover", "load", "unload", "onload", "onunload", "open", "close", "onOpen", "onClose", "_loaded", "_children", "_events"];
  it("has no own property named like an Obsidian view member, and no onload/onResize override", () => {
    const v = new FlashcardsView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    const own = Object.getOwnPropertyNames(v).filter((n) => !["app", "leaf", "contentEl", "containerEl", "refs"].includes(n));
    expect(own.filter((n) => RESERVED.includes(n))).toEqual([]);
    for (const m of ["onload", "onResize"]) expect(Object.prototype.hasOwnProperty.call(FlashcardsView.prototype, m)).toBe(false);
  });

  it("defines no method that replaces an internal View method", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    expect(Object.getOwnPropertyNames(FlashcardsView.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
  });

  it("its own fields and methods are prefixed fc or are the standard view hooks", () => {
    const v = new FlashcardsView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    const hooks = ["getViewType", "getDisplayText", "getIcon", "getState", "setState", "onOpen", "onClose", "constructor"];
    const own = [...Object.getOwnPropertyNames(FlashcardsView.prototype), ...Object.getOwnPropertyNames(v)];
    expect(own.filter((n) => !n.startsWith("fc") && !hooks.includes(n) && !["app", "leaf", "contentEl", "containerEl", "refs"].includes(n))).toEqual([]);
    expect(typeof v.getIcon()).toBe("string");
  });
});

describe("styles", () => {
  const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
  const src = readFileSync(resolve(__dirname, "../../src/flashcards/flashcardsView.ts"), "utf8");

  it("every class the view uses has a rule", () => {
    const classes = new Set([...src.matchAll(/bookspaces-fc-[a-z-]+/g)].map((m) => m[0]));
    expect(classes.size).toBeGreaterThan(10);
    for (const c of classes) expect(css, c).toContain(`.${c}`);
    expect(css).toContain(".bookspaces-fc-card.is-flipped");
  });

  it("honours reduced motion, centres with a max width, and has 44px targets on mobile", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.bookspaces-fc-inner \{ transition: none; \} \}/);
    expect(css).toMatch(/\.bookspaces-fc-page \{[^}]*max-width: 32rem/);
    expect(css).toMatch(/\.bookspaces-fc-card \{[^}]*min-height: 14rem/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-fc-btn[^{]*\{ min-width: 44px; min-height: 44px; \}/);
    expect(css).toMatch(/\.bookspaces-fc-text \{[^}]*overflow-y: auto/);
    expect(css).toContain("var(--background-secondary)");
  });
});
