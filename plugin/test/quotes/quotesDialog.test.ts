// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App, TFile, WorkspaceLeaf } from "obsidian";
import { QuotesView } from "../../src/quotes/quotesView";
import { registerQuotesCommands } from "../../src/quotes";
import { openQuoteDialog } from "../../src/quotes/quotesModal";
import { addInboxQuote, readInboxQuotes } from "../../src/quotes/quotesInboxIo";
import { hasAllTags, parseTagInput, stripTags } from "../../src/core/quoteTags";
import { cleanReference, stripQuoteMarkers } from "../../src/core/quotesInbox";
import { loadBooks } from "../../src/vault/books";
import { click, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { FakeEditor, Menu, Notice, Plugin, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { mount, resetWorld, row, settle } from "../helpers/panel";

let modal: HTMLElement | null = null;
vi.mock("obsidian", async (orig) => {
  const m = await orig<typeof import("../helpers/obsidian")>();
  class Capturing extends m.Modal {
    override open(): void {
      document.body.appendChild(this.contentEl);
      modal = this.contentEl;
      super.open();
    }
    override close(): void {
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
});

const A = (a: FakeApp) => a as unknown as App;
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const INBOX = "Guide/BOOKSPACE_QUOTES.md";
const inbox = (app: FakeApp) => app.vault.content(INBOX);
const f = (sel: string) => modal!.querySelector<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>(sel)!;
const quote = () => f(".bookspaces-quotes-textarea");
const input = (i: number) => modal!.querySelectorAll<HTMLInputElement>(".bookspaces-quotes-input")[i]; // 0 comment, 1 tags, 2 reference
const btn = (sel: string) => modal!.querySelector<HTMLButtonElement>(sel)!;
const warn = () => modal!.querySelector(".bookspaces-quotes-warning")!;
const keydown = (el: Element, k: string, mod = false) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: mod, bubbles: true, cancelable: true }));

async function books(app: FakeApp) {
  return loadBooks(A(app));
}
async function open(app: FakeApp, init: Parameters<typeof openQuoteDialog>[2], done?: () => void) {
  openQuoteDialog(A(app), await books(app), init, done);
  await settle();
}

describe("pure helpers", () => {
  it("normalises typed tags", () => {
    expect(parseTagInput("#a, b  #A category/tag3,, #9 /x")).toEqual(["a", "b", "category/tag3"]);
    expect(parseTagInput("")).toEqual([]);
  });
  it("removes tags from a comment, not from code", () => {
    expect(stripTags("Why. #a #b/c")).toBe("Why.");
    expect(stripTags("see #a here `#code` x")).toBe("see here `#code` x");
    expect(stripTags("#a")).toBe("");
  });
  it("matches all tags, nested and case-insensitively", () => {
    expect(hasAllTags(["category/tag3", "x"], ["category"])).toBe(true);
    expect(hasAllTags(["category/tag3"], ["cat"])).toBe(false);
    expect(hasAllTags(["a"], ["A", "b"])).toBe(false);
    expect(hasAllTags(undefined, [])).toBe(true);
    expect(hasAllTags(undefined, ["a"])).toBe(false);
  });
  it("strips one level of > and a leading dash", () => {
    expect(stripQuoteMarkers("> one\n>\n> two")).toBe("one\n\ntwo");
    expect(stripQuoteMarkers(">> nested")).toBe("> nested");
    expect(stripQuoteMarkers("plain > not")).toBe("plain > not");
    expect(cleanReference("— Surah 2")).toBe("Surah 2");
  });
});

describe("the dialog", () => {
  it("saves the fields as one block and says so", async () => {
    const app = makeVault();
    const done = vi.fn();
    await open(app, { root: "Guide" }, done);
    expect(modal!.querySelector("select")).toBeTruthy(); // not fixed: a selector
    typeInto(quote(), "line one\nline two");
    typeInto(input(0), "Why it matters.");
    typeInto(input(1), "#faith, category/tag3 faith");
    typeInto(input(2), "— Surah 2:255");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("Why it matters. #faith #category/tag3\n> line one\n> line two\n>\n> — Surah 2:255\n");
    expect(Notice.messages).toContain("Added to Guide Quotes");
    expect(done).toHaveBeenCalled();
    expect(modal!.isConnected).toBe(false);
  });

  it("refuses an empty quote and writes nothing", async () => {
    const app = makeVault();
    await open(app, { root: "Guide" });
    typeInto(quote(), "  \n ");
    typeInto(input(0), "comment only");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(warn().classList.contains("is-hidden")).toBe(false);
    expect(warn().textContent).toBe("Enter the quote first.");
    expect(app.vault.getAbstractFileByPath(INBOX)).toBeNull();
    expect(modal!.isConnected).toBe(true);
  });

  it("needs a Bookspace when none is chosen", async () => {
    const app = makeVault();
    await open(app, { root: null });
    typeInto(quote(), "q");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(warn().textContent).toBe("Choose a Bookspace first.");
    f("select").value = "Guide";
    f("select").dispatchEvent(new Event("change"));
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("> q\n");
  });

  it("Enter in the quote is a new line; Ctrl+Enter saves; Enter elsewhere saves", async () => {
    const app = makeVault();
    await open(app, { root: "Guide", fixed: true });
    expect(modal!.querySelector("select")).toBeNull();
    typeInto(quote(), "a");
    const plain = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    quote().dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    await settle();
    expect(app.vault.getAbstractFileByPath(INBOX)).toBeNull();
    keydown(quote(), "Enter", true);
    await settle();
    expect(inbox(app)).toBe("> a\n");
    await open(app, { root: "Guide", fixed: true });
    typeInto(quote(), "b");
    keydown(input(2), "Enter");
    await settle();
    expect(inbox(app)).toBe("> a\n\n> b\n");
  });

  it("strips pasted > markers and keeps a typed dash out of the reference", async () => {
    const app = makeVault();
    await open(app, { root: "Guide", fixed: true, text: "> pasted\n> more" });
    expect(quote().value).toBe("pasted\nmore");
    typeInto(quote(), "> a\n> b");
    typeInto(input(2), "— Src");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("> a\n> b\n>\n> — Src\n");
  });

  it("Save and add another keeps the Bookspace, clears the fields and refocuses", async () => {
    const app = makeVault();
    await open(app, { root: "Math" });
    f("select").value = "Guide";
    typeInto(quote(), "one");
    typeInto(input(1), "t");
    click(btn(".bookspaces-quotes-again"));
    await settle();
    expect(modal!.isConnected).toBe(true);
    expect(quote().value).toBe("");
    expect(input(1).value).toBe("");
    expect(f("select").value).toBe("Guide");
    typeInto(quote(), "two");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("#t\n> one\n\n> two\n");
    expect(Notice.messages.filter((m) => m === "Added to Guide Quotes")).toHaveLength(2);
  });

  it("has no Save and add another when editing, and prefills", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { comment: "Why. #a", tags: ["b/c"], text: "t1\nt2", reference: "Ref" });
    const [q] = await readInboxQuotes(A(app), "Guide");
    await open(app, { root: "Guide", fixed: true, edit: q });
    expect(btn(".bookspaces-quotes-again")).toBeNull();
    expect(quote().value).toBe("t1\nt2");
    expect(input(0).value).toBe("Why.");
    expect(input(1).value).toBe("#a #b/c");
    expect(input(2).value).toBe("Ref");
    typeInto(quote(), "changed");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("Why. #a #b/c\n> changed\n>\n> — Ref\n");
  });

  it("does not write over a block that changed meanwhile", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "one" });
    const [q] = await readInboxQuotes(A(app), "Guide");
    await open(app, { root: "Guide", fixed: true, edit: q });
    await app.vault.modify(file(app, INBOX), "> other\n");
    typeInto(quote(), "x");
    click(btn(".bookspaces-quotes-submit"));
    await settle();
    expect(inbox(app)).toBe("> other\n");
    expect(Notice.messages.join()).toContain("changed since");
    expect(modal!.isConnected).toBe(true);
  });
});

function shell(app: FakeApp) {
  const plugin = Object.assign(new Plugin(app), {
    commands: [] as any[],
    addCommand(c: any) { this.commands.push(c); },
    registerEvent() {},
  });
  registerQuotesCommands(plugin as never);
  return plugin;
}

describe("commands", () => {
  it("are registered with distinct ids", () => {
    const p = shell(makeVault());
    expect(p.commands.map((c) => [c.id, c.name])).toEqual([["add-quote", "Add quote…"], ["add-selection-to-quotes", "Add selection to Quotes"]]);
  });

  it("Add quote… opens the dialog on the active page's Bookspace, with no editor", async () => {
    const app = makeVault();
    const p = shell(app);
    app.workspace.open(file(app, "Notes/Alpha note.md"));
    p.commands[0].callback();
    await settle();
    expect(f("select").value).toBe("Notes");
    expect(quote().value).toBe("");
  });

  it("says so when there is no Bookspace", async () => {
    const p = shell(makeVault({ empty: true }));
    p.commands[0].callback();
    await settle();
    expect(Notice.messages.join()).toContain("no Bookspace");
  });

  it("Add selection is available only with a selection and pre-fills the quote", async () => {
    const app = makeVault();
    const p = shell(app);
    const ed = new FakeEditor("");
    const cmd = p.commands[1];
    expect(cmd.editorCheckCallback(true, ed)).toBe(false);
    ed.selected = "  \n ";
    expect(cmd.editorCheckCallback(true, ed)).toBe(false);
    ed.selected = "chosen words";
    expect(cmd.editorCheckCallback(true, ed)).toBe(true);
    expect(modal).toBeNull();
    app.workspace.open(file(app, "Guide/Intro.md"));
    cmd.editorCheckCallback(false, ed);
    await settle();
    expect(quote().value).toBe("chosen words");
    expect(f("select").value).toBe("Guide");
  });

  it("the editor menu has the item only with a selection", async () => {
    const app = makeVault();
    const handlers: ((m: unknown, e: unknown) => void)[] = [];
    app.workspace.on = ((name: string, cb: never) => (name === "editor-menu" && handlers.push(cb), { off() {} })) as never;
    shell(app);
    expect(handlers).toHaveLength(1);
    const ed = new FakeEditor("");
    const m1 = new Menu();
    handlers[0](m1, ed);
    expect(m1.titles).toEqual([]);
    ed.selected = "sel";
    const m2 = new Menu();
    handlers[0](m2, ed);
    expect(m2.titles).toEqual(["Add selection to Quotes"]);
    app.workspace.open(file(app, "Guide/Intro.md"));
    m2.click("Add selection to Quotes");
    await settle();
    expect(quote().value).toBe("sel");
  });
});

describe("the Quotes page", () => {
  async function view(app: FakeApp) {
    const v = new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    await settle(600);
    return v;
  }
  const items = (v: QuotesView) => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-quotes-item")];
  const texts = (v: QuotesView) => items(v).map((i) => i.querySelector(".bookspaces-quotes-text")!.textContent);
  const chip = (v: QuotesView, tag: string) => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-quotes-tags .bookspaces-quotes-chip")].find((c) => c.textContent === `#${tag}`)!;

  it("the Add quote… button opens the dialog fixed to the book, and the list and the nav count follow", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    const v = await view(app);
    click(v.contentEl.querySelector(".bookspaces-quotes-add")!);
    await settle();
    expect(modal!.querySelector("select")).toBeNull();
    typeInto(quote(), "fresh");
    click(btn(".bookspaces-quotes-submit"));
    await settle(800);
    expect(texts(v)).toEqual(["fresh"]);
    expect(row(p, "Quotes").textContent).toBe("Quotes (1)");
  });

  it("a row without comment, tags or reference has none of them but a menu", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "bare" });
    const v = await view(app);
    const el = items(v)[0];
    for (const c of ["comment", "reference", "tags"]) expect(el.querySelector(`.bookspaces-quotes-${c}`)).toBeNull();
    expect(el.querySelector(".bookspaces-quotes-menu")).toBeTruthy();
  });

  it("shows the comment without its tags, and the tags as chips", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { comment: "Why", tags: ["a"], text: "q" });
    await app.vault.modify(file(app, "Guide/Intro.md"), "# W\n\nNote #p/x here\n> page quote\n");
    const v = await view(app);
    const comments = items(v).map((i) => i.querySelector(".bookspaces-quotes-comment")!.textContent);
    expect(comments).toEqual(["Note here", "Why"]);
    expect(items(v).every((i) => i.querySelector(".bookspaces-quotes-chip"))).toBe(true);
  });

  it("inbox rows: Edit… and Delete; page rows: only Open page", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "# W\n\n> page quote\n");
    await addInboxQuote(A(app), "Guide", { comment: "c", tags: ["t"], text: "inbox q", reference: "R" });
    const v = await view(app);
    const [pageRow, inboxRow] = items(v);
    click(pageRow.querySelector(".bookspaces-quotes-menu")!);
    expect(Menu.last!.titles).toEqual(["Open page"]);
    click(inboxRow.querySelector(".bookspaces-quotes-menu")!);
    expect(Menu.last!.titles).toEqual(["Edit…", "Delete"]);
    Menu.last!.click("Edit…");
    await settle();
    expect(quote().value).toBe("inbox q");
    expect(input(1).value).toBe("#t");
    typeInto(quote(), "edited");
    click(btn(".bookspaces-quotes-submit"));
    await settle(800);
    expect(texts(v)).toEqual(["page quote", "edited"]);
    click(items(v)[1].querySelector(".bookspaces-quotes-menu")!);
    Menu.last!.click("Delete");
    await settle();
    expect(modal!.textContent).toContain("Delete");
    click(btn(".bookspaces-quotes-delete"));
    await settle(800);
    expect(texts(v)).toEqual(["page quote"]);
    expect(inbox(app)).toBe("");
  });

  it("a stale Edit or Delete shows the changed notice and writes nothing", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "one" });
    const v = await view(app);
    await app.vault.modify(file(app, INBOX), "> two\n");
    click(items(v)[0].querySelector(".bookspaces-quotes-menu")!);
    Menu.last!.click("Delete");
    await settle();
    click(btn(".bookspaces-quotes-delete"));
    await settle();
    expect(Notice.messages.join()).toContain("changed since the list was drawn");
    expect(inbox(app)).toBe("> two\n");
  });

  it("tag chips filter: all of them, nested, text filter on top, clear", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { tags: ["category/tag3", "x"], text: "one apple" });
    await addInboxQuote(A(app), "Guide", { tags: ["category"], text: "two apple" });
    await addInboxQuote(A(app), "Guide", { tags: ["x"], text: "three pear" });
    await addInboxQuote(A(app), "Guide", { text: "four" });
    const v = await view(app);
    expect(texts(v)).toHaveLength(4);
    click(chip(v, "category"));
    expect(texts(v)).toEqual(["one apple", "two apple"]); // `category` also matches `category/tag3`
    const active = v.contentEl.querySelector(".bookspaces-quotes-active")!;
    expect(active.classList.contains("is-hidden")).toBe(false);
    expect(active.textContent).toContain("#category");
    click(chip(v, "x")); // both: must have all
    expect(texts(v)).toEqual(["one apple"]);
    click(chip(v, "category/tag3"));
    expect(texts(v)).toEqual(["one apple"]);
    // clear one chip with its x
    click([...active.querySelectorAll<HTMLElement>(".bookspaces-quotes-chip")].find((c) => c.textContent === "#category/tag3 ×")!);
    click([...active.querySelectorAll<HTMLElement>(".bookspaces-quotes-chip")].find((c) => c.textContent === "#x ×")!);
    expect(texts(v)).toEqual(["one apple", "two apple"]);
    // the text filter applies on top
    const box = v.contentEl.querySelector<HTMLInputElement>(".bookspaces-quotes-filter")!;
    typeInto(box, "two");
    expect(texts(v)).toEqual(["two apple"]);
    typeInto(box, "nothing");
    expect(v.contentEl.textContent).toContain("No matches.");
    typeInto(box, "");
    click(v.contentEl.querySelector(".bookspaces-quotes-clear")!);
    expect(texts(v)).toHaveLength(4);
    expect(active.classList.contains("is-hidden")).toBe(true);
  });
});
