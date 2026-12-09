// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { click, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownView, WorkspaceLeaf as FakeLeaf, setPlatform } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, q, resetWorld, row, settle } from "../helpers/panel";

beforeEach(resetWorld);

const file = (app: FakeApp, path: string) => app.vault.getAbstractFileByPath(path) as TFile;
const INTRO = "# Welcome\n\nA **side channel attack** is bad. The **key** opens.\n";

/** The Guide vault with some boldfaced pages (Intro, Basics, and the unsorted Extra). */
async function glossVault(fm?: string): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  await app.vault.modify(file(app, "Guide/Intro.md"), INTRO);
  await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics Live\n\nAnother **key** here.\n");
  await app.vault.modify(file(app, "Guide/Extra.md"), "# Extra page\n\nAn **Apple** a day.\n");
  return app;
}

describe("Glossary row in the panel", () => {
  it("is one plain row above Unsorted: no chevron, count or saved state", async () => {
    const app = await glossVault();
    const p = await mount(app, { root: "Guide" });
    const kids = [...bodyEl(p).children].map((c) => c.className);
    expect(kids.indexOf("bookspaces-glossary")).toBeGreaterThan(kids.indexOf("bookspaces-list"));
    expect(kids.indexOf("bookspaces-glossary")).toBeLessThan(kids.indexOf("bookspaces-unsorted"));
    const r = row(p, "Glossary");
    expect(r.textContent).toBe("Glossary (4)");
    expect(r.querySelector("[data-icon]")).toBeNull();
    expect([...app.device.keys()].some((k) => k.includes("glossary"))).toBe(false);
  });

  it("draws a divider above it when the book does not end with a separator", async () => {
    const p = await mount(await glossVault(), { root: "Guide" });
    expect(q(p.el, ".bookspaces-glossary > .bookspaces-sep")).not.toBeNull();
  });

  it("does not add a second divider when the book already ends with ---, and writes nothing", async () => {
    const app = await glossVault();
    const man = file(app, "Guide/BOOKSPACE.md");
    await app.vault.process(man, (t) => t.trimEnd() + "\n\n---\n");
    const before = app.vault.content(man.path);
    const p = await mount(app, { root: "Guide" });
    expect(q(p.el, ".bookspaces-list > .bookspaces-sep:last-child")).not.toBeNull();
    expect(q(p.el, ".bookspaces-glossary > .bookspaces-sep")).toBeNull();
    expect(q(p.el, ".bookspaces-glossary")).not.toBeNull();
    expect(app.vault.content(man.path)).toBe(before);
  });

  it("keeps Unsorted's own divider after it", async () => {
    const p = await mount(await glossVault(), { root: "Guide" });
    expect(q(p.el, ".bookspaces-unsorted > .bookspaces-sep")).not.toBeNull();
  });

  it("is hidden when the option is off, and when the book has no term", async () => {
    expect(q((await mount(await glossVault("bookspaceGlossary: false"), { root: "Guide" })).el, ".bookspaces-glossary")).toBeNull();
    resetWorld();
    expect(q((await mount(makeVault(), { root: "Guide" })).el, ".bookspaces-glossary")).toBeNull();
  });

  it("never lists BOOKSPACE.md or SUMMARY.md terms", async () => {
    const app = await glossVault();
    await app.vault.create("Guide/SUMMARY.md", "A **summaryterm** here.");
    const p = await mount(app, { root: "Guide" });
    const g = await openView(p.app, "Guide");
    expect(g.text()).not.toContain("summaryterm");
  });

  it("click opens the Glossary view for this book (reusing the main leaf logic)", async () => {
    const app = await glossVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Glossary"));
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-glossary", state: { root: "Guide" }, active: true }]);
    expect(app.workspace.revealed).toHaveLength(1);
    expect(app.workspace.leftSplit.collapsed).toBe(0);
  });

  it("on a phone the click also closes the drawer", async () => {
    setPlatform("phone");
    const app = await glossVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Glossary"));
    await settle();
    expect(app.workspace.leftSplit.collapsed).toBe(1);
  });

  it("while filtering it shows only if the text matches 'glossary'", async () => {
    const p = await mount(await glossVault(), { root: "Guide" });
    typeInto(filterInput(p), "gloss");
    expect(q(p.el, ".bookspaces-glossary")).not.toBeNull();
    typeInto(filterInput(p), "welcome");
    expect(q(p.el, ".bookspaces-glossary")).toBeNull();
    typeInto(filterInput(p), "");
    expect(q(p.el, ".bookspaces-glossary")).not.toBeNull();
  });

  it("is highlighted while its page is the active view, for that book", async () => {
    const app = await glossVault();
    const p = await mount(app, { root: "Guide" });
    expect(row(p, "Glossary").classList.contains("is-active")).toBe(false);
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    v.root = "Guide";
    app.workspace.activeView = v;
    app.workspace.trigger("active-leaf-change");
    await settle();
    expect(row(p, "Glossary").classList.contains("is-active")).toBe(true);
  });

  it("appears after a page gains its first bold term (live)", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    expect(q(p.el, ".bookspaces-glossary")).toBeNull();
    await app.vault.modify(file(app, "Guide/Intro.md"), INTRO);
    await settle(600);
    expect(q(p.el, ".bookspaces-glossary")).not.toBeNull();
  });

  it("does not redraw the panel when a page edit leaves its terms unchanged", async () => {
    const app = await glossVault();
    const p = await mount(app, { root: "Guide" });
    const list = q(p.el, ".bookspaces-list");
    await app.vault.modify(file(app, "Guide/Intro.md"), "\n\n" + INTRO);
    await settle(600);
    expect(q(p.el, ".bookspaces-list")).toBe(list);
  });
});

// ------------------------------------------------------------------ the Glossary page
async function openView(app: FakeApp, root: string | null) {
  const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root }, {} as never);
  await settle(600);
  const el = v.contentEl;
  return {
    v, el,
    text: () => el.textContent ?? "",
    entries: () => [...el.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")],
    letters: () => [...el.querySelectorAll(".bookspaces-glossary-letter")].map((x) => x.textContent),
  };
}

describe("Glossary page", () => {
  it("renders rules, the heading, the book title, letter groups and entries", async () => {
    const g = await openView(await glossVault(), "Guide");
    expect(g.el.querySelectorAll("hr")).toHaveLength(2);
    expect(g.el.querySelector("h1")!.textContent).toBe("Glossary");
    expect(g.el.querySelector(".bookspaces-glossary-sub")).toBeNull(); // no repeated book title
    expect(g.letters()).toEqual(["A", "K", "S"]);
    const e = g.entries().find((x) => x.textContent!.startsWith("side channel attack"))!;
    expect(e.querySelector(".bookspaces-glossary-term")!.textContent).toBe("side channel attack");
    expect(e.textContent).toBe("side channel attack — A side channel attack is bad.");
    expect(e.querySelector(".bookspaces-glossary-sentence strong")!.textContent).toBe("side channel attack");
    expect(e.getAttribute("title")).toBe("Welcome"); // source page: tooltip only
    expect(e.querySelector(".bookspaces-glossary-page-title")).toBeNull();
  });

  it("lists a term that is alone on its line with a muted placeholder instead of a sentence", async () => {
    const app = await glossVault();
    await app.vault.modify(file(app, "Guide/Extra.md"), "# Extra page\n\n**Lone term**\n\nAn **Apple** a day.\n");
    const g = await openView(app, "Guide");
    const e = g.entries().find((x) => x.querySelector(".bookspaces-glossary-term")!.textContent === "Lone term")!;
    expect(e.textContent).toBe("Lone term — No definition yet");
    expect(e.querySelector(".bookspaces-glossary-lone")!.textContent).toBe("No definition yet");
    expect(e.querySelector(".bookspaces-glossary-sentence")).toBeNull();
    const apple = g.entries().find((x) => x.querySelector(".bookspaces-glossary-term")!.textContent === "Apple")!;
    expect(apple.querySelector(".bookspaces-glossary-lone")).toBeNull();
  });

  it("shows duplicate terms from different pages as separate entries, in page order", async () => {
    const g = await openView(await glossVault(), "Guide");
    const keys = g.entries().filter((x) => x.querySelector(".bookspaces-glossary-term")!.textContent === "key");
    expect(keys.map((k) => k.getAttribute("title"))).toEqual(["Welcome", "Basics Live"]);
  });

  it("filter narrows the entries without rebuilding the input", async () => {
    const g = await openView(await glossVault(), "Guide");
    const input = g.el.querySelector<HTMLInputElement>(".bookspaces-glossary-filter")!;
    typeInto(input, "apple");
    expect(g.entries()).toHaveLength(1);
    typeInto(input, "zzz");
    expect(g.text()).toContain("No matches.");
    typeInto(input, "");
    expect(g.entries()).toHaveLength(4);
    expect(g.el.querySelector(".bookspaces-glossary-filter")).toBe(input);
  });

  it("scans lazily: a hint first, then the entries", async () => {
    const app = await glossVault();
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    expect(v.contentEl.textContent).toContain("Scanning glossary…");
    await settle(600);
    expect(v.contentEl.textContent).not.toContain("Scanning");
    expect(v.contentEl.querySelectorAll(".bookspaces-glossary-entry")).toHaveLength(4);
  });

  it("updates live on modify, rename and delete of a page", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    await app.vault.modify(file(app, "Guide/Extra.md"), "# Extra page\n\nA **Zebra** crossing.\n");
    await settle(600);
    expect(g.letters()).toEqual(["K", "S", "Z"]);
    await app.vault.rename(file(app, "Guide/Extra.md"), "Guide/Moved.md");
    await settle(600);
    expect(g.letters()).toEqual(["K", "S", "Z"]); // the cache followed the file
    expect(g.entries().map((e) => e.getAttribute("title"))).toContain("Extra page");
    await app.vault.delete(file(app, "Guide/Moved.md"));
    await settle(600);
    expect(g.letters()).toEqual(["K", "S"]);
    await app.vault.create("Guide/New.md", "An **Orchid**.");
    await settle(600);
    expect(g.letters()).toEqual(["K", "O", "S"]);
  });

  it("restores sanely: the root is in the view state; a missing book gives a message", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    expect(g.v.getState()).toEqual({ root: "Guide" });
    const gone = await openView(app, "Nowhere");
    expect(gone.text()).toContain("This book is no longer available.");
    const none = await openView(app, null);
    expect(none.text()).toContain("no longer available");
  });

  it("says when the option is off or there are no terms", async () => {
    expect((await openView(await glossVault("bookspaceGlossary: false"), "Guide")).text()).toContain("turned off");
    resetWorld();
    expect((await openView(makeVault(), "Guide")).text()).toContain("No boldfaced terms");
  });

  it("clicking an entry opens the page in a tab and selects the term in the editor", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    const intro = file(app, "Guide/Intro.md");
    const mv = new MarkdownView(intro, "source", INTRO);
    app.workspace.activeView = mv;
    const e = g.entries().find((x) => x.querySelector(".bookspaces-glossary-term")!.textContent === "key" && x.getAttribute("title") === "Welcome")!;
    click(e);
    await settle();
    expect(app.workspace.opened).toEqual([intro]);
    const from = INTRO.indexOf("**key**") + 2;
    expect(app.workspace.openOpts[0].eState.match.matches).toEqual([[from, from + 3]]);
    expect(app.workspace.openOpts[0].eState.line).toBe(2);
    expect(mv.editor.selection).toEqual({ from: { line: 2, ch: 40 }, to: { line: 2, ch: 43 } });
    expect(mv.editor.scrolled!.center).toBe(true);
    expect(app.workspace.activated).toHaveLength(1);
  });

  it("in reading mode it sets the ephemeral match state instead", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    const intro = file(app, "Guide/Intro.md");
    const mv = new MarkdownView(intro, "preview");
    app.workspace.activeView = mv;
    click(g.entries().find((x) => x.textContent!.startsWith("key"))!);
    await settle();
    const from = INTRO.indexOf("**key**") + 2;
    expect(mv.ephemeral).toEqual([{ line: 2, match: { content: INTRO, matches: [[from, from + 3]] } }]);
  });

  it("re-finds the term nearest the old line when the page changed since the scan", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    const intro = file(app, "Guide/Intro.md");
    const changed = "# Welcome\n\nNew intro line.\n\n" + INTRO.slice(11);
    await app.vault.modify(intro, changed); // not yet rescanned: no settle
    const mv = new MarkdownView(intro, "source", changed);
    app.workspace.activeView = mv;
    click(g.entries().find((x) => x.textContent!.startsWith("key"))!);
    await settle(1);
    const from = changed.indexOf("**key**") + 2;
    expect(app.workspace.openOpts[app.workspace.openOpts.length - 1].eState.match.matches).toEqual([[from, from + 3]]);
    expect(mv.editor.selection!.from.line).toBe(4);
  });

  it("falls back to opening with just a line when the term is gone", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    await app.vault.modify(file(app, "Guide/Intro.md"), "# Welcome\n\nnothing bold\n");
    click(g.entries().find((x) => x.textContent!.startsWith("key"))!);
    await settle(1);
    expect(app.workspace.openOpts[app.workspace.openOpts.length - 1]).toEqual({ eState: { line: 2 } });
  });

  it("highlight failures never break opening", async () => {
    const app = await glossVault();
    const g = await openView(app, "Guide");
    const mv = new MarkdownView(file(app, "Guide/Intro.md"), "source", INTRO);
    mv.editor.setSelection = () => { throw new Error("boom"); };
    app.workspace.activeView = mv;
    click(g.entries().find((x) => x.textContent!.startsWith("key"))!);
    await settle();
    expect(app.workspace.opened).toHaveLength(1);
  });

  it("on a phone it navigates in the current leaf and does not focus the editor", async () => {
    setPlatform("phone");
    const app = await glossVault();
    const g = await openView(app, "Guide");
    const mv = new MarkdownView(file(app, "Guide/Intro.md"), "source", INTRO);
    app.workspace.activeView = mv;
    click(g.entries().find((x) => x.textContent!.startsWith("key"))!);
    await settle();
    expect(mv.editor.selection).not.toBeNull();
    expect(mv.editor.focused).toBe(false);
  });
});
