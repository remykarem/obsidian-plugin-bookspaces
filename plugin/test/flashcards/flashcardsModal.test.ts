// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { ConceptsView } from "../../src/concepts";
import { FlashcardsModal, openFlashcardsDialog } from "../../src/glossary";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { QuotesView } from "../../src/quotes/quotesView";
import { FIELD_TABLE, cleanLayout, defaultLayout, type FlashcardSourceId } from "../../src/core/flashcardFields";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { Menu, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

let modal: HTMLElement | null = null;
let closes = 0;
vi.mock("obsidian", async (orig) => {
  const m = await orig<typeof import("../helpers/obsidian")>();
  class Capturing extends m.Modal {
    override open(): void {
      document.body.appendChild(this.contentEl);
      modal = this.contentEl;
      super.open();
    }
    override close(): void {
      closes++;
      super.close();
      this.contentEl.remove();
    }
  }
  return { ...m, Modal: Capturing };
});

beforeEach(() => {
  resetWorld();
  document.body.innerHTML = "";
  modal = null;
  closes = 0;
});

const m = () => modal!;
const q = (sel: string) => m().querySelector<HTMLElement>(sel)!;
const start = () => q(".bookspaces-fcm-start") as HTMLButtonElement;
const radio = (n: 1 | 2) => m().querySelector<HTMLInputElement>(`.bookspaces-fcm-pages[value="${n}"]`)!;
/** The checkbox of a field in a page group. */
const box = (page: 1 | 2, id: string) => m().querySelector<HTMLInputElement>(`.bookspaces-fcm-page${page} .bookspaces-fcm-field[value="${id}"]`)!;
const ticked = (page: 1 | 2) => [...m().querySelectorAll<HTMLInputElement>(`.bookspaces-fcm-page${page} .bookspaces-fcm-field`)].filter((c) => c.checked).map((c) => c.value);
const labels = (page: 1 | 2) => [...m().querySelectorAll(`.bookspaces-fcm-page${page} .bookspaces-fcm-check`)].map((l) => l.textContent);
const tick = (c: HTMLInputElement, on: boolean) => {
  c.checked = on;
  c.dispatchEvent(new Event("change", { bubbles: true }));
};
const pick = (n: 1 | 2) => {
  radio(n).checked = true;
  radio(n).dispatchEvent(new Event("change", { bubbles: true }));
};
const open = (app: FakeApp, source: FlashcardSourceId, root = "Guide") => openFlashcardsDialog(app as never, root, source);

describe("the Flashcards dialog", () => {
  it("opens with the defaults of each source: two pages, today's cards", () => {
    for (const [source, p1, p2] of [
      ["glossary", ["term"], ["definition"]],
      ["quotes", ["comment"], ["quote"]],
      ["concepts", ["term"], ["definition"]],
    ] as const) {
      open(makeVault(), source);
      expect(radio(2).checked).toBe(true);
      expect(radio(1).checked).toBe(false);
      expect(ticked(1)).toEqual(p1);
      expect(ticked(2)).toEqual(p2);
      expect(start().disabled).toBe(false);
      expect(q(".bookspaces-fcm-msg").textContent).toBe("");
    }
  });

  it("offers the fields of its source, labelled, in table order, on both pages", () => {
    open(makeVault(), "quotes");
    expect(labels(1)).toEqual(FIELD_TABLE.quotes.map((f) => f.label));
    expect(labels(2)).toEqual(["Comment", "Quote", "Reference", "Tags", "Nearest heading", "Page title"]);
    open(makeVault(), "concepts");
    expect(labels(1)).toEqual(["Term", "Definition", "Also known as"]);
    open(makeVault(), "glossary");
    expect(labels(2)).toEqual(["Term", "Definition", "Also known as", "Nearest heading", "Page title"]);
  });

  it("is titled with its source and its groups say which page they are", () => {
    open(makeVault(), "glossary");
    const modalObj = new FlashcardsModal(makeVault() as never, "G", "quotes");
    modalObj.open();
    expect(modalObj.titleEl.textContent).toBe("Flashcards · Quotes");
    expect(q(".bookspaces-fcm-page1 .bookspaces-fcm-legend").textContent).toBe("Page 1 (front)");
    expect(q(".bookspaces-fcm-page2 .bookspaces-fcm-legend").textContent).toBe("Page 2 (back)");
  });

  it("choosing 1 page hides page 2 and renames page 1; choosing 2 brings it back with its ticks", () => {
    open(makeVault(), "glossary");
    tick(box(2, "heading"), true);
    pick(1);
    expect(q(".bookspaces-fcm-page2").hidden).toBe(true);
    expect(q(".bookspaces-fcm-page1").hidden).toBe(false);
    expect(q(".bookspaces-fcm-page1 .bookspaces-fcm-legend").textContent).toBe("On the card");
    pick(2);
    expect(q(".bookspaces-fcm-page2").hidden).toBe(false);
    expect(ticked(2)).toEqual(["definition", "heading"]);
    expect(q(".bookspaces-fcm-page1 .bookspaces-fcm-legend").textContent).toBe("Page 1 (front)");
  });

  it("Start is disabled with a short message when a shown page has no field, and enabled after ticking", () => {
    open(makeVault(), "glossary");
    tick(box(1, "term"), false);
    expect(start().disabled).toBe(true);
    expect(q(".bookspaces-fcm-msg").textContent).toBe("Choose at least one field for page 1.");
    tick(box(1, "definition"), true);
    expect(start().disabled).toBe(false);
    expect(q(".bookspaces-fcm-msg").textContent).toBe("");
    tick(box(2, "definition"), false);
    expect(start().disabled).toBe(true);
    expect(q(".bookspaces-fcm-msg").textContent).toBe("Choose at least one field for page 2.");
  });

  it("page 2 being empty does not matter with one page; page 1 being empty still does", () => {
    open(makeVault(), "quotes");
    tick(box(2, "quote"), false);
    pick(1);
    expect(start().disabled).toBe(false);
    tick(box(1, "comment"), false);
    expect(start().disabled).toBe(true);
    expect(q(".bookspaces-fcm-msg").textContent).toBe("Choose at least one field.");
  });

  it("Cancel closes and opens nothing", async () => {
    const app = makeVault();
    open(app, "glossary");
    q(".bookspaces-fcm-cancel").click();
    await settle();
    expect(closes).toBe(1);
    expect(app.workspace.viewStates).toEqual([]);
  });

  it("Start opens the Flashcards view with the chosen layout in its state, and closes", async () => {
    const app = makeVault();
    open(app, "quotes", "Notes");
    tick(box(1, "tags"), true);
    tick(box(2, "reference"), true);
    tick(box(2, "pageTitle"), true);
    start().click();
    await settle();
    expect(closes).toBe(1);
    expect(app.workspace.viewStates).toEqual([
      { type: "bookspaces-flashcards", state: { root: "Notes", source: "quotes", layout: { pages: 2, page1: ["comment", "tags"], page2: ["quote", "reference", "pageTitle"] } }, active: true },
    ]);
  });

  it("1 page: the layout has no page 2, whatever was ticked there", async () => {
    const app = makeVault();
    open(app, "glossary");
    tick(box(2, "heading"), true);
    pick(1);
    tick(box(1, "pageTitle"), true);
    start().click();
    await settle();
    expect(app.workspace.viewStates[0].state.layout).toEqual({ pages: 1, page1: ["term", "pageTitle"], page2: [] });
  });

  it("starting with the defaults sends exactly the default layout, and what it sends survives cleaning", async () => {
    for (const source of ["glossary", "quotes", "concepts"] as const) {
      const app = makeVault();
      open(app, source);
      start().click();
      await settle();
      const sent = app.workspace.viewStates[0].state.layout;
      expect(sent).toEqual(defaultLayout(source));
      expect(cleanLayout(source, sent)).toEqual(sent);
    }
  });

  it("Enter starts (also from a checkbox) but not twice, and a disabled Start ignores Enter", async () => {
    const app = makeVault();
    open(app, "glossary");
    const target = box(1, "term");
    const enter = () => target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    enter();
    enter();
    await settle();
    expect(app.workspace.viewStates).toHaveLength(1);
    open(app, "glossary");
    tick(box(1, "term"), false);
    box(1, "term").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle();
    expect(app.workspace.viewStates).toHaveLength(1);
  });

  it("Enter on the Cancel button is left to the button", async () => {
    const app = makeVault();
    open(app, "glossary");
    q(".bookspaces-fcm-cancel").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle();
    expect(app.workspace.viewStates).toEqual([]);
  });

  it("is stateless: a second dialog opens with the defaults again, whatever the last one did", async () => {
    const app = makeVault();
    open(app, "glossary");
    pick(1);
    tick(box(1, "heading"), true);
    start().click();
    await settle();
    open(app, "glossary");
    expect(radio(2).checked).toBe(true);
    expect(ticked(1)).toEqual(["term"]);
    expect(ticked(2)).toEqual(["definition"]);
    const src = (await import("node:fs")).readFileSync((await import("node:path")).resolve(__dirname, "../../src/glossary/flashcardsModal.ts"), "utf8");
    expect(src).not.toMatch(/localStorage|loadData|saveData/);
  });

  it("has no member named like an Obsidian Modal member", () => {
    const own = Object.getOwnPropertyNames(new FlashcardsModal(makeVault() as never, "G", "glossary"));
    expect(own.filter((n) => ["open", "close", "load", "unload", "onload", "onunload", "onResize", "file", "source", "scope"].includes(n))).toEqual([]);
  });

  it("uses plain labelled controls (radios and checkboxes inside labels), nothing hover-only", () => {
    open(makeVault(), "glossary");
    expect(m().querySelectorAll("label.bookspaces-fcm-check input[type=checkbox]")).toHaveLength(10);
    expect(m().querySelectorAll("label.bookspaces-fcm-choice input[type=radio]")).toHaveLength(2);
    expect(q(".bookspaces-fcm-choices").getAttribute("role")).toBe("radiogroup");
    expect(q(".bookspaces-fcm-msg").getAttribute("role")).toBe("alert");
  });
});

describe("styles", () => {
  it("every bookspaces-fc / bookspaces-fcm class the sources, view and dialog use has a rule", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    const dir = resolve(__dirname, "../../src/flashcards");
    const files = [...readdirSync(dir).map((f) => resolve(dir, f)), resolve(__dirname, "../../src/glossary/flashcardsModal.ts")];
    const src = files.map((f) => readFileSync(f, "utf8")).join("");
    const used = new Set([...src.matchAll(/bookspaces-fcm?-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map((m) => m[0]));
    expect(used.size).toBeGreaterThan(20);
    for (const c of used) expect(css, c).toContain(`.${c}`);
  });
});

describe("the three ••• menus open the dialog first", () => {
  const choose = async (v: { onPaneMenu(m: never, s: string): void }) => {
    const menu = new Menu();
    v.onPaneMenu(menu as never, "tab-header");
    menu.click("Flashcards");
    await settle();
  };

  it("Glossary: Cancel opens nothing; Start opens the view for this book from the Glossary", async () => {
    const app = makeVault();
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    await v.setState({ root: "Notes" });
    await choose(v);
    expect(app.workspace.viewStates).toEqual([]);
    q(".bookspaces-fcm-cancel").click();
    await settle();
    expect(app.workspace.viewStates).toEqual([]);
    await choose(v);
    start().click();
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-flashcards", state: { root: "Notes", source: "glossary", layout: defaultLayout("glossary") }, active: true }]);
  });

  it("Quotes: the dialog is the Quotes one", async () => {
    const app = makeVault();
    const v = new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    await v.setState({ root: "Guide" });
    await choose(v);
    expect(labels(1)).toContain("Quote");
    start().click();
    await settle();
    expect(app.workspace.viewStates[0].state).toEqual({ root: "Guide", source: "quotes", layout: defaultLayout("quotes") });
  });

  it("Concepts: the dialog is the Concepts one, without heading or page title", async () => {
    const app = makeVault();
    const v = new ConceptsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    await v.setState({ root: "Guide" }, {} as never);
    await choose(v);
    expect(labels(1)).toEqual(["Term", "Definition", "Also known as"]);
    start().click();
    await settle();
    expect(app.workspace.viewStates[0].state).toEqual({ root: "Guide", source: "concepts", layout: defaultLayout("concepts") });
  });
});
