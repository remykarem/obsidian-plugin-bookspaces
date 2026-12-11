// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { App, TFile, WorkspaceLeaf } from "obsidian";
import { QuotesView } from "../../src/quotes/quotesView";
import { QuotesModel } from "../../src/quotes/quotesModel";
import { addInboxQuote, deleteInboxQuote, editInboxQuote, quotesInboxPath, readInboxQuotes } from "../../src/quotes/quotesInboxIo";
import { loadBooks } from "../../src/vault/books";
import { cardFromQuote } from "../../src/flashcards/quotesSource";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { Notice, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { mount, resetWorld, row, settle } from "../helpers/panel";

beforeEach(() => {
  resetWorld();
});

const A = (a: FakeApp) => a as unknown as App;
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const INBOX = "Guide/BOOKSPACE_QUOTES.md";

async function guide(app: FakeApp) {
  return (await loadBooks(A(app))).find((b) => b.root === "Guide")!;
}

describe("quotes inbox io", () => {
  it("creates the file on first save, then appends", async () => {
    const app = makeVault();
    expect(await readInboxQuotes(A(app), "Guide")).toEqual([]);
    expect(await addInboxQuote(A(app), "Guide", { comment: "c #t", text: "one" })).toBe(true);
    expect(await app.vault.read(file(app, INBOX))).toBe("c #t\n> one\n");
    await addInboxQuote(A(app), "Guide", { text: "two", reference: "R" });
    expect((await readInboxQuotes(A(app), "Guide")).map((q) => q.text)).toEqual(["one", "two"]);
  });
  it("edits and deletes are guarded", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "one" });
    await addInboxQuote(A(app), "Guide", { text: "two" });
    const [a, b] = await readInboxQuotes(A(app), "Guide");
    expect(await editInboxQuote(A(app), "Guide", a, { text: "ONE" })).toBe(true);
    // a is stale now
    Notice.messages = [];
    expect(await deleteInboxQuote(A(app), "Guide", a)).toBe(false);
    expect(Notice.messages.join()).toContain("changed since");
    expect(await deleteInboxQuote(A(app), "Guide", b)).toBe(true);
    expect(await app.vault.read(file(app, INBOX))).toBe("> ONE\n");
  });
  it("says so when the file is gone", async () => {
    const app = makeVault();
    Notice.messages = [];
    expect(await deleteInboxQuote(A(app), "Guide", { line: 0, raw: "> x" })).toBe(false);
    expect(Notice.messages.join()).toContain("is gone");
  });
});

describe("QuotesModel with an inbox", () => {
  it("page quotes in book order, then inbox quotes in file order", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "# W\n\n> page quote\n");
    await addInboxQuote(A(app), "Guide", { comment: "c #t", text: "i1", reference: "Ref" });
    await addInboxQuote(A(app), "Guide", { text: "i2" });
    const qs = await new QuotesModel(A(app)).quotes(await guide(app));
    expect(qs.map((q) => [q.origin, q.text])).toEqual([["page", "page quote"], ["inbox", "i1"], ["inbox", "i2"]]);
    expect(qs[1]).toMatchObject({ path: INBOX, source: "Inbox", reference: "Ref", tags: ["t"], comment: "c #t" });
    expect(quotesInboxPath("Guide")).toBe(INBOX);
  });
  it("is empty when the option is off", async () => {
    const app = makeVault({ guideFm: "bookspaceQuotes: false" });
    await addInboxQuote(A(app), "Guide", { text: "i1" });
    expect(await new QuotesModel(A(app)).quotes(await guide(app))).toEqual([]);
  });
  it("sees a change of the file", async () => {
    const app = makeVault();
    const m = new QuotesModel(A(app));
    await addInboxQuote(A(app), "Guide", { text: "i1" });
    expect(await m.quotes(await guide(app))).toHaveLength(1);
    await addInboxQuote(A(app), "Guide", { text: "i2" });
    expect(await m.quotes(await guide(app))).toHaveLength(2);
  });
  it("the inbox file is never read as a page", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "i1" });
    const qs = await new QuotesModel(A(app)).quotes(await guide(app));
    expect(qs.filter((q) => q.origin === "page")).toEqual([]);
  });
  it("the nav count includes inbox quotes and follows a change", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "i1" });
    const p = await mount(app, { root: "Guide" });
    expect(row(p, "Quotes").textContent).toBe("Quotes (1)");
    await addInboxQuote(A(app), "Guide", { text: "i2" });
    await settle(800);
    expect(row(p, "Quotes").textContent).toBe("Quotes (2)");
  });
  it("a flashcard has the quote as back and Inbox as source", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { comment: "c", text: "i1", reference: "R" });
    const [q] = await new QuotesModel(A(app)).quotes(await guide(app));
    expect(cardFromQuote(q)).toMatchObject({ front: "c", back: "i1", from: "Inbox" });
  });
});

describe("Quotes view with inbox quotes", () => {
  async function open(app: FakeApp) {
    const v = new QuotesView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    await settle(600);
    return v;
  }
  it("shows Inbox, the reference and the tags, and refreshes when the file changes", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { comment: "Why", tags: ["a", "b/c"], text: "q1", reference: "Surah 2:255" });
    const v = await open(app);
    const item = v.contentEl.querySelector<HTMLElement>(".bookspaces-quotes-item")!;
    expect(item.querySelector(".bookspaces-quotes-source")!.textContent).toBe("Inbox");
    expect(item.querySelector(".bookspaces-quotes-reference")!.textContent).toBe("— Surah 2:255");
    expect(item.querySelector(".bookspaces-quotes-tags")!.textContent).toBe("#a#b/c");
    expect(item.querySelector(".bookspaces-quotes-text")!.textContent).toBe("q1");
    await addInboxQuote(A(app), "Guide", { text: "q2" });
    await settle(800);
    expect(v.contentEl.querySelectorAll(".bookspaces-quotes-item")).toHaveLength(2);
    // filter by reference and by tag
    const input = v.contentEl.querySelector<HTMLInputElement>(".bookspaces-quotes-filter")!;
    input.value = "surah";
    input.dispatchEvent(new Event("input"));
    expect(v.contentEl.querySelectorAll(".bookspaces-quotes-item")).toHaveLength(1);
    input.value = "#b/c";
    input.dispatchEvent(new Event("input"));
    expect(v.contentEl.querySelectorAll(".bookspaces-quotes-item")).toHaveLength(1);
  });
  it("a row without reference or tags draws neither", async () => {
    const app = makeVault();
    await addInboxQuote(A(app), "Guide", { text: "plain" });
    const v = await open(app);
    expect(v.contentEl.querySelector(".bookspaces-quotes-reference")).toBeNull();
    expect(v.contentEl.querySelector(".bookspaces-quotes-tags")).toBeNull();
  });
});
