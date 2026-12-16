// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { ConceptsView, VIEW_TYPE_CONCEPTS, registerConceptsCommand } from "../../src/concepts";
import { defaultRoot, openConceptDialog } from "../../src/concepts/conceptsModal";
import { conceptsSource, cardFromConcept, conceptCardKey } from "../../src/flashcards/conceptsSource";
import { FlashcardsView } from "../../src/flashcards";
import { GlossaryModel } from "../../src/glossary";
import { buildGlossary } from "../../src/glossary/glossary";
import { parseConcepts } from "../../src/core/concepts";
import { TagsModel } from "../../src/tags/tagsModel";
import { QuotesModel } from "../../src/quotes";
import { TermSource } from "../../src/termMarks/termSource";
import { findMatches } from "../../src/core/termMatcher";
import { loadBooks } from "../../src/vault/books";
import { addNoteConceptItem } from "../../src/panel/noteMenu";
import { rightClick } from "../helpers/events";
import { lastMenu } from "../helpers/panel";
import { click, key, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { Menu, MarkdownRenderer, Notice, Plugin, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, q, resetWorld, row, settle } from "../helpers/panel";
import { seeded } from "../flashcards/deck.test";

beforeEach(() => {
  resetWorld();
  document.body.innerHTML = "";
  MarkdownRenderer.calls.length = 0;
});

const CFILE = "Guide/BOOKSPACE_CONCEPTS.md";
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const text = (app: FakeApp, p = CFILE) => app.vault.content(p);

/** The Guide vault with a concepts file: Basics defines "Key" in bold; Alpha is defined only in the file; Beta has no definition. */
async function conceptVault(fm?: string, concepts = "# My concepts\n\n- **Key** — a secret\n- **Alpha** — first letter\n- **Beta**\nnote line\n"): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics Live\n\nThe **key** opens.\n");
  app.vault.seed(CFILE, concepts);
  return app;
}

async function openView(app: FakeApp, root: string | null = "Guide") {
  const v = new ConceptsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root }, {} as never);
  await settle(600);
  const el = v.contentEl;
  const items = () => [...el.querySelectorAll<HTMLElement>(".bookspaces-concepts-item")];
  return { v, el, items, text: () => el.textContent ?? "" };
}

/** The open dialog's pieces. Modals are not attached by the fake, so find them through the app's last modal. */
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
const field = (sel: string) => modal!.querySelector<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>(sel)!;
const btn = (sel: string) => modal!.querySelector<HTMLButtonElement>(sel)!;

describe("the concepts file is not a page", () => {
  // Even when the manifest links it, it is not read as a page by Tags, Quotes or the Glossary, and it is never Unsorted.
  async function linked(): Promise<{ app: FakeApp; loaded: Awaited<ReturnType<typeof loadBooks>>[number] }> {
    const app = await conceptVault(undefined, "- **Zed** — **bold** #sometag\n> a quote\n");
    await app.vault.modify(file(app, "Guide/BOOKSPACE.md"), text(app, "Guide/BOOKSPACE.md")! + "\n- [[BOOKSPACE_CONCEPTS]]\n");
    const loaded = (await loadBooks(app as never)).find((b) => b.root === "Guide")!;
    return { app, loaded };
  }

  it("is in no Unsorted list", async () => {
    const p = await mount(await conceptVault(), { root: "Guide" });
    const unsorted = [...p.el.querySelectorAll(".bookspaces-unsorted .bookspaces-entry-title")].map((e) => e.textContent);
    expect(unsorted).toContain("Extra page");
    expect(unsorted.join()).not.toMatch(/CONCEPTS/i);
  });

  it("is not scanned for bold terms by the Glossary (its lines are concepts only)", async () => {
    const { app, loaded } = await linked();
    const model = new GlossaryModel(app as never);
    model.data(loaded, [loaded]);
    await settle(400);
    const entries = model.data(loaded, [loaded]).entries;
    expect(entries.map((e) => e.term)).toContain("Zed");
    expect(entries.map((e) => e.term)).not.toContain("bold");
    expect(entries.filter((e) => e.path === CFILE).every((e) => e.concept)).toBe(true);
  });

  it("gives no tags and no quotes", async () => {
    const { app, loaded } = await linked();
    expect(new TagsModel(app as never).pages(loaded).map((p) => p.path)).not.toContain(CFILE);
    expect((await new QuotesModel(app as never).quotes(loaded)).map((q) => q.path)).not.toContain(CFILE);
  });
});

describe("Concepts row in the panel", () => {
  it("is one plain row below Quotes and above Unsorted", async () => {
    const p = await mount(await conceptVault(), { root: "Guide" });
    const kids = [...bodyEl(p).children].map((c) => c.className);
    expect(kids.indexOf("bookspaces-concepts")).toBe(kids.indexOf("bookspaces-quotes") + 1);
    expect(kids.indexOf("bookspaces-concepts")).toBeLessThan(kids.indexOf("bookspaces-unsorted"));
    expect(row(p, "Concepts").textContent).toBe("Concepts (3)");
    expect(q(p.el, ".bookspaces-concepts > .bookspaces-sep")).toBeNull();
  });
  it("draws the divider when it is the only generated row", async () => {
    const p = await mount(await conceptVault("bookspaceGlossary: false\nbookspaceTags: false\nbookspaceQuotes: false"), { root: "Guide" });
    expect(q(p.el, ".bookspaces-concepts > .bookspaces-sep")).not.toBeNull();
  });
  it("is hidden when the option is off, and shows when there is no concepts file", async () => {
    expect(q((await mount(await conceptVault("bookspaceConcepts: false"), { root: "Guide" })).el, ".bookspaces-concepts")).toBeNull();
    resetWorld();
    expect(q((await mount(makeVault(), { root: "Guide" })).el, ".bookspaces-concepts")).not.toBeNull();
  });
  it("follows the panel filter", async () => {
    const p = await mount(await conceptVault(), { root: "Guide" });
    typeInto(filterInput(p), "conc");
    await settle();
    expect(q(p.el, ".bookspaces-concepts")).not.toBeNull();
    typeInto(filterInput(p), "zzz");
    await settle();
    expect(q(p.el, ".bookspaces-concepts")).toBeNull();
  });
  it("opens the Concepts page for the book", async () => {
    const app = await conceptVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Concepts"));
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: VIEW_TYPE_CONCEPTS, state: { root: "Guide" }, active: true }]);
  });
});

describe("Concepts view", () => {
  it("identifies itself and keeps its book in the state", async () => {
    const g = await openView(await conceptVault());
    expect([g.v.getViewType(), g.v.getDisplayText(), g.v.getIcon(), g.v.getState()]).toEqual([VIEW_TYPE_CONCEPTS, "Concepts", "lightbulb", { root: "Guide" }]);
  });

  it("lists the concepts in file order, definition rendered as Markdown, todo style without one", async () => {
    const g = await openView(await conceptVault());
    expect(g.items().map((e) => [e.querySelector(".bookspaces-concepts-term")?.textContent, e.querySelector(".bookspaces-concepts-definition")?.textContent ?? null])).toEqual([
      ["Key", "a secret"], ["Alpha", "first letter"], ["Beta", null],
    ]);
    expect(g.items().map((e) => e.classList.contains("is-todo"))).toEqual([false, false, true]);
    expect(g.items()[2].querySelector(".bookspaces-concepts-empty")?.textContent).toBe("no definition yet");
    expect(g.items()[0].querySelector(".bookspaces-concepts-term")?.tagName).toBe("STRONG");
    expect([...new Set(MarkdownRenderer.calls.map((c) => c.sourcePath))]).toEqual([CFILE]);
  });

  it("marks a concept a page defines in bold, case-insensitively, and the badge opens that page", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    const badges = g.items().map((e) => e.querySelector(".bookspaces-concepts-defined")?.textContent ?? null);
    expect(badges).toEqual(["defined in Basics Live", null, null]);
    expect(g.items()).toHaveLength(3); // covered ones stay
    click(g.items()[0].querySelector(".bookspaces-concepts-defined")!);
    await settle();
    expect(app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Basics.md"]);
  });

  it("filters on term and definition, with No matches", async () => {
    const g = await openView(await conceptVault());
    const input = g.el.querySelector<HTMLInputElement>(".bookspaces-concepts-filter")!;
    typeInto(input, "LETTER");
    expect(g.items()).toHaveLength(1);
    typeInto(input, "zzz");
    expect(g.text()).toContain("No matches.");
  });

  it("says what to do when there are none, or the option is off", async () => {
    expect((await openView(makeVault())).text()).toContain("No concepts yet. Use the Add concept command.");
    resetWorld();
    expect((await openView(await conceptVault("bookspaceConcepts: false"))).text()).toContain("Concepts are turned off for this book.");
    resetWorld();
    expect((await openView(makeVault(), "Nope")).text()).toContain("This book is no longer available.");
  });

  it("redraws when the file changes", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    await app.vault.modify(file(app, CFILE), "- **Only** — one\n");
    await settle(600);
    expect(g.items().map((e) => e.querySelector(".bookspaces-concepts-term")?.textContent)).toEqual(["Only"]);
  });

  it("every item has an always visible ⋯ button; Edit… rewrites the line, Delete asks first", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    const more = g.items()[1].querySelector<HTMLElement>(".bookspaces-concepts-more")!;
    expect(more.textContent).toBe("⋯");
    click(more);
    expect(Menu.last!.titles).toEqual(["Edit…", "Create page", "Delete"]);
    Menu.last!.click("Edit…");
    expect(field(".bookspaces-concepts-input").value).toBe("Alpha");
    expect(field(".bookspaces-concepts-textarea").value).toBe("first letter");
    expect(field(".bookspaces-concepts-select").disabled).toBe(true);
    typeInto(field(".bookspaces-concepts-input"), "Alpha2");
    field(".bookspaces-concepts-textarea").value = "changed";
    click(btn(".bookspaces-concepts-submit"));
    await settle(600);
    expect(text(app)).toBe("# My concepts\n\n- **Key** — a secret\n- **Alpha2** — changed\n- **Beta**\nnote line\n");
    expect(g.items().map((e) => e.querySelector(".bookspaces-concepts-term")?.textContent)).toEqual(["Key", "Alpha2", "Beta"]);

    click(g.items()[2].querySelector(".bookspaces-concepts-more")!);
    Menu.last!.click("Delete");
    expect(modal!.textContent).toContain('Delete "Beta"');
    expect(text(app)).toContain("**Beta**");
    click(btn(".bookspaces-concepts-delete"));
    await settle(600);
    expect(text(app)).toBe("# My concepts\n\n- **Key** — a secret\n- **Alpha2** — changed\nnote line\n");
    expect(g.items()).toHaveLength(2);
  });

  it("cancelling the delete changes nothing; a stale line is refused with a Notice", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    const before = text(app);
    click(g.items()[0].querySelector(".bookspaces-concepts-more")!);
    Menu.last!.click("Delete");
    click(btn(".bookspaces-concepts-cancel"));
    expect(text(app)).toBe(before);
    click(g.items()[0].querySelector(".bookspaces-concepts-more")!);
    Menu.last!.click("Delete");
    app.vault.seed(CFILE, "- **Moved** — x\n- **Key** — a secret\n");
    click(btn(".bookspaces-concepts-delete"));
    await settle(600);
    expect(text(app)).toBe("- **Moved** — x\n- **Key** — a secret\n");
    expect(Notice.messages.join()).toContain("changed since the list was drawn");
  });

  it("the Add concept… button opens the dialog with this book fixed", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    click(g.el.querySelector(".bookspaces-concepts-add")!);
    expect(field(".bookspaces-concepts-select").value).toBe("Guide");
    expect(field(".bookspaces-concepts-select").disabled).toBe(true);
    typeInto(field(".bookspaces-concepts-input"), "Gamma");
    click(btn(".bookspaces-concepts-submit"));
    await settle(600);
    expect(text(app)).toMatch(/- \*\*Gamma\*\*\n$/);
    expect(g.items()).toHaveLength(4);
  });

  it("the pane menu adds Flashcards for the concepts deck", async () => {
    const g = await openView(await conceptVault());
    const menu = new Menu();
    g.v.onPaneMenu(menu as never, "tab-header");
    expect(menu.titles).toEqual(["Standard pane item", "Flashcards"]);
    expect(menu.find("Flashcards").icon).toBe("layers");
  });
});

describe("Add concept dialog", () => {
  const open = async (app: FakeApp, root: string | null) => {
    openConceptDialog(app as never, await loadBooks(app as never), { root });
    await settle();
  };

  it("adds to an existing file, keeping other lines, and with no definition", async () => {
    const app = await conceptVault();
    await open(app, "Guide");
    expect(field(".bookspaces-concepts-select").value).toBe("Guide");
    typeInto(field(".bookspaces-concepts-input"), "  New  term ");
    field(".bookspaces-concepts-textarea").value = "line one\nline two";
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).toBe("# My concepts\n\n- **Key** — a secret\n- **Alpha** — first letter\n- **Beta**\nnote line\n- **New term** — line one line two\n");
    expect(modal!.isConnected).toBe(false);
  });

  it("creates the file when missing", async () => {
    const app = makeVault();
    await open(app, "Guide");
    typeInto(field(".bookspaces-concepts-input"), "First");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).toBe("- **First**\n");
  });

  it("needs a term and a bookspace; Enter in Term submits only when valid", async () => {
    const app = await conceptVault();
    await open(app, null);
    expect(field(".bookspaces-concepts-select").value).toBe("");
    expect(field(".bookspaces-concepts-select").selectedOptions[0].textContent).toBe("Choose a bookspace");
    expect(btn(".bookspaces-concepts-submit").disabled).toBe(true);
    typeInto(field(".bookspaces-concepts-input"), "Gamma");
    key(field(".bookspaces-concepts-input"), "Enter");
    await settle();
    expect(text(app)).not.toContain("Gamma");
    field(".bookspaces-concepts-select").value = "Guide";
    field(".bookspaces-concepts-select").dispatchEvent(new Event("change"));
    expect(btn(".bookspaces-concepts-submit").disabled).toBe(false);
    key(field(".bookspaces-concepts-input"), "Enter");
    await settle();
    expect(text(app)).toContain("- **Gamma**");
  });

  it("lists only existing books, by name", async () => {
    const app = makeVault();
    await open(app, "Guide");
    expect([...field(".bookspaces-concepts-select").options].map((o) => o.textContent)).toEqual(["Choose a bookspace", "Guide", "Math", "Notes"]);
  });

  it("warns about a duplicate (case-insensitive) and adds only on a second click", async () => {
    const app = await conceptVault();
    await open(app, "Guide");
    typeInto(field(".bookspaces-concepts-input"), "KEY");
    await settle();
    const warn = modal!.querySelector(".bookspaces-concepts-warning")!;
    expect(warn.classList.contains("is-hidden")).toBe(false);
    expect(warn.textContent).toBe("Already in Guide's concepts");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).not.toContain("**KEY**");
    expect(btn(".bookspaces-concepts-submit").textContent).toBe("Add anyway");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).toMatch(/- \*\*KEY\*\*\n$/);
  });

  it("editing a concept does not count itself as a duplicate", async () => {
    const app = await conceptVault();
    const g = await openView(app);
    click(g.items()[0].querySelector(".bookspaces-concepts-more")!);
    Menu.last!.click("Edit…");
    await settle();
    expect(modal!.querySelector(".bookspaces-concepts-warning")!.classList.contains("is-hidden")).toBe(true);
    expect(btn(".bookspaces-concepts-submit").textContent).toBe("Save");
  });

  it("tells the writer when the write fails", async () => {
    const app = await conceptVault();
    await open(app, "Guide");
    app.vault.process = async () => {
      throw new Error("disk full");
    };
    typeInto(field(".bookspaces-concepts-input"), "Gamma");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(Notice.messages).toContain("Couldn't update BOOKSPACE_CONCEPTS.md: disk full");
    expect(modal!.isConnected).toBe(true);
  });

  it("starts on the book of the active page, else the only book, else asks", () => {
    const books = [{ root: "A" }, { root: "A/B" }, { root: "C" }] as never[];
    expect(defaultRoot(books, "A/B/x.md")).toBe("A/B");
    expect(defaultRoot(books, "A/x.md")).toBe("A");
    expect(defaultRoot(books, "Z/x.md")).toBeNull();
    expect(defaultRoot(books, null)).toBeNull();
    expect(defaultRoot([{ root: "A" }] as never[], null)).toBe("A");
  });

  it("the command opens the dialog on the active page's book, and says so when there is no book", async () => {
    const app = await conceptVault();
    const plugin = Object.assign(new Plugin(app), { commands: [] as { id: string; name: string; callback: () => void }[], addCommand(c: never) { this.commands.push(c); } });
    registerConceptsCommand(plugin as never);
    expect(plugin.commands.map((c) => [c.id, c.name])).toEqual([["add-concept", "Add concept…"]]);
    app.workspace.open(file(app, "Notes/Alpha note.md"));
    plugin.commands[0].callback();
    await settle();
    expect(field(".bookspaces-concepts-select").value).toBe("Notes");
    resetWorld();
    const none = Object.assign(new Plugin(makeVault({ empty: true })), { commands: [] as { callback: () => void }[], addCommand(c: never) { this.commands.push(c); } });
    registerConceptsCommand(none as never);
    none.commands[0].callback();
    await settle();
    expect(Notice.messages.join()).toContain("no bookspace yet");
  });
});

describe("defined concepts feed the Glossary and the term marks", () => {
  it("lists every concept as a Concepts entry (defined or not), and a page's own definition wins", async () => {
    const app = await conceptVault();
    const loaded = (await loadBooks(app as never)).find((b) => b.root === "Guide")!;
    const model = new GlossaryModel(app as never);
    model.data(loaded, [loaded]);
    await settle(400);
    const entries = model.data(loaded, [loaded]).entries;
    const terms = entries.map((e) => `${e.term}|${e.title}`);
    expect(terms).toContain("Alpha|Concepts");
    expect(terms.filter((t) => t.toLowerCase().startsWith("key"))).toEqual(["key|Basics Live"]); // the page wins, no duplicate
    expect(terms).toContain("Beta|Concepts");
    expect(entries.find((e) => e.term === "Beta")).toMatchObject({ path: CFILE, sentence: "", concept: true, lone: true, line: 4 });
    const alpha = entries.find((e) => e.term === "Alpha")!;
    expect(alpha).toMatchObject({ path: CFILE, sentence: "first letter", concept: true, lone: false });
    expect(text(app)!.slice(alpha.start, alpha.end)).toBe("**Alpha**");
  });

  it("buildGlossary keeps the first of duplicate concepts, and sorts them in", () => {
    const concepts = parseConcepts("- **b** — 1\n- **B** — 2\n- **a** — 3\n");
    const out = buildGlossary([{ path: "p.md", title: "P", terms: [] }], { path: "c.md", title: "Concepts", concepts });
    expect(out.map((e) => [e.term, e.sentence])).toEqual([["a", "3"], ["b", "1"]]);
  });

  it("the glossary follows edits to the concepts file", async () => {
    const app = await conceptVault();
    const loaded = (await loadBooks(app as never)).find((b) => b.root === "Guide")!;
    const model = new GlossaryModel(app as never);
    const seen = vi.fn();
    model.subscribe(seen);
    model.data(loaded, [loaded]);
    await settle(400);
    await app.vault.modify(file(app, CFILE), "- **Alpha** — changed\n");
    model.fileEvent("modify", file(app, CFILE)); // the views forward every vault event
    await settle(400);
    expect(model.data(loaded, [loaded]).entries.find((e) => e.term === "Alpha")?.sentence).toBe("changed");
    expect(seen).toHaveBeenCalled();
    const f = file(app, CFILE);
    await app.vault.delete(f);
    model.fileEvent("delete", f);
    await settle(400);
    expect(model.data(loaded, [loaded]).entries.some((e) => e.concept)).toBe(false);
  });

  it("marks every concept in pages (undefined ones too), and nothing inside the concepts file", async () => {
    const app = await conceptVault();
    await loadBooks(app as never);
    const src = new TermSource(app as never);
    src.forPath("Guide/Intro.md", true);
    await settle(400);
    const t = src.forPath("Guide/Intro.md", true)!;
    expect(findMatches(t.matcher, "Alpha and Beta and key").map((m) => m.key)).toEqual(["alpha", "beta", "key"]);
    expect(t.entryOf("alpha")?.path).toBe(CFILE);
    expect(src.forPath(CFILE, true)).toBeNull();
    expect(src.forPath("Guide/BOOKSPACE.md", true)).toBeNull();
  });
});

describe("Flashcards from Concepts", () => {
  const stateOf = (v: FlashcardsView) => v.getState();
  async function fcView(app: FakeApp, state: unknown) {
    const v = new FlashcardsView(new FakeLeaf(app) as unknown as WorkspaceLeaf, seeded(1));
    document.body.appendChild(v.contentEl);
    await v.setState(state);
    await v.onOpen();
    await settle(600);
    return v;
  }

  it("cards: term in front, definition behind, empty back allowed", () => {
    const [a, b] = parseConcepts("- **A** — x\n- **B**\n");
    expect(cardFromConcept("Guide", a)).toMatchObject({ front: "A", back: "x", from: "Concepts" });
    expect(cardFromConcept("Guide", b)).toMatchObject({ front: "B", back: "" });
    expect(conceptCardKey({ root: "G", concept: a })).toBe(conceptCardKey({ root: "G", concept: { ...a, definition: "y", line: 9 } }));
  });

  it("builds the deck, titles the tab, and persists the source", async () => {
    const app = await conceptVault();
    const v = await fcView(app, { root: "Guide", source: "concepts" });
    expect(stateOf(v)).toEqual({ root: "Guide", source: "concepts", layout: { pages: 2, page1: ["term"], page2: ["definition"] } });
    expect(v.getDisplayText()).toBe("Flashcards · Concepts · Guide");
    expect(v.contentEl.querySelector(".bookspaces-fc-count")?.textContent).toBe("1 / 3");
    const terms = new Set<string>();
    for (let i = 0; i < 3; i++) {
      terms.add(v.contentEl.querySelector(".bookspaces-fc-term")!.textContent!);
      click(v.contentEl.querySelector('[aria-label="Next card"]')!);
    }
    expect(terms).toEqual(new Set(["Key", "Alpha", "Beta"]));
  });

  it("old states still restore as the Glossary", async () => {
    const app = await conceptVault();
    expect(stateOf(await fcView(app, { root: "Guide" })).source).toBe("glossary");
    expect(stateOf(await fcView(app, { root: "Guide", source: "bogus" })).source).toBe("glossary");
  });

  it("is unavailable when the option is off, and empty without concepts", async () => {
    const off = await fcView(await conceptVault("bookspaceConcepts: false"), { root: "Guide", source: "concepts" });
    expect(off.contentEl.textContent).toContain("Concepts are turned off for this book.");
    resetWorld();
    const none = await fcView(makeVault(), { root: "Guide", source: "concepts" });
    expect(none.contentEl.textContent).toContain("This book has no concepts yet.");
  });

  it("source id and label", () => {
    const s = conceptsSource(makeVault() as never);
    expect([s.id, s.label]).toEqual(["concepts", "Concepts"]);
  });
});

describe("shape guard (Obsidian's open() broke on a view once)", () => {
  const RESERVED = ["file", "source", "scope", "navigation", "icon", "app", "leaf", "containerEl", "contentEl", "headerEl", "titleEl", "actionsEl", "inlineTitleEl", "closeable", "hoverPopover", "load", "unload", "onload", "onunload", "open", "close", "onOpen", "onClose", "_loaded", "_children", "_events"];
  const BASE = ["app", "leaf", "contentEl", "containerEl", "refs"];
  const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
  it("has no own property named like an Obsidian view member, and no internal-method override", () => {
    const v = new ConceptsView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    expect(Object.getOwnPropertyNames(v).filter((n) => !BASE.includes(n) && RESERVED.includes(n))).toEqual([]);
    expect(Object.getOwnPropertyNames(ConceptsView.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
  });
  it("its own fields and methods are prefixed cn or are the standard view hooks", () => {
    const v = new ConceptsView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    const hooks = ["getViewType", "getDisplayText", "getIcon", "getState", "setState", "onOpen", "onClose", "onPaneMenu", "constructor"];
    const own = [...Object.getOwnPropertyNames(ConceptsView.prototype), ...Object.getOwnPropertyNames(v)];
    expect(own.filter((n) => !n.startsWith("cn") && !hooks.includes(n) && !BASE.includes(n))).toEqual([]);
  });
  it("the dialogs' own members are prefixed cm (a Modal has open, close, scope, app, ...)", () => {
    const src = readFileSync(resolve(__dirname, "../../src/concepts/conceptsModal.ts"), "utf8");
    const bodies = [...src.matchAll(/^class \w+ extends Modal \{\n([\s\S]*?)\n\}\n/gm)].map((m) => m[1]).join("\n");
    expect(bodies.length).toBeGreaterThan(500);
    const members = [...bodies.matchAll(/^  (?:private |public |protected )?(?:async )?([A-Za-z_]\w*)\s*(?:\(|[:=!])/gm)].map((m) => m[1]);
    const hooks = ["constructor", "onOpen", "onClose"];
    expect(members.filter((n) => !n.startsWith("cm") && !hooks.includes(n))).toEqual([]);
  });
});

describe("styles", () => {
  const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
  const sources = ["conceptsView.ts", "conceptsPanel.ts", "conceptsModal.ts"].map((f) => readFileSync(resolve(__dirname, "../../src/concepts", f), "utf8")).join("\n");
  it("every class the feature uses has a rule", () => {
    const classes = new Set([...sources.matchAll(/(?:bookspaces-concepts[a-z-]*|is-concepts-row)/g)].map((m) => m[0]));
    expect(classes.size).toBeGreaterThan(15);
    for (const c of classes) expect(css, c).toContain(`.${c}`);
    for (const c of ["bookspaces-fc-concept", "bookspaces-glossary-source", "bookspaces-concepts-item.is-todo", "bookspaces-concepts-warning.is-hidden"]) expect(css, c).toContain(`.${c}`);
  });
  it("has 44px targets on mobile for the filter, add, more, defined, inputs and buttons", () => {
    for (const c of ["more", "defined"]) expect(css).toMatch(new RegExp(`body\\.is-mobile \\.bookspaces-concepts-${c} \\{[^}]*min-height: 44px`));
    expect(css).toMatch(/body\.is-mobile \.bookspaces-concepts-filter, body\.is-mobile \.bookspaces-concepts-add \{ min-height: 44px/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-concepts-input, body\.is-mobile \.bookspaces-concepts-select \{ min-height: 44px/);
  });
});

describe("Add to concepts (a page action)", () => {
  async function setup() {
    const app = await conceptVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "---\ntags: x\n---\n# [[Big|Intro]] **idea**\n\nIt is the\nfirst paragraph.\n\nSecond.\n");
    await loadBooks(app as never);
    const menuFor = (path: string, source = "more-options") => {
      const m = new Menu();
      addNoteConceptItem(app as never, m as never, source, file(app, path));
      return m;
    };
    return { app, menuFor };
  }
  const dialog = () => ({
    term: field(".bookspaces-concepts-input").value,
    def: field(".bookspaces-concepts-textarea").value,
    book: field(".bookspaces-concepts-select").value,
  });

  it("is in the more-options and file-explorer menus, with the lightbulb icon", async () => {
    const { menuFor } = await setup();
    for (const src of ["more-options", "file-explorer-context-menu"]) {
      const m = menuFor("Guide/Intro.md", src);
      expect(m.titles).toEqual(["Add to concepts"]);
      expect(m.find("Add to concepts").icon).toBe("lightbulb");
    }
    expect(menuFor("Guide/Intro.md", "tab-header").titles).toEqual([]);
    expect(menuFor("Guide/Extra.md").titles).toEqual(["Add to concepts"]); // Unsorted page of the book
  });

  it("is absent on the book files, non-notes, and notes outside any book", async () => {
    const { app, menuFor } = await setup();
    expect(menuFor("Guide/BOOKSPACE.md").titles).toEqual([]);
    expect(menuFor(CFILE).titles).toEqual([]);
    app.vault.seed("Guide/pic.png", "x");
    expect(menuFor("Guide/pic.png").titles).toEqual([]);
    app.vault.seed("Elsewhere/Out.md", "# Out");
    expect(menuFor("Elsewhere/Out.md").titles).toEqual([]);
    expect(menuFor("Loose.md").titles).toEqual([]);
  });

  it("opens the dialog prefilled, with the only book chosen, and adds the line", async () => {
    const { app, menuFor } = await setup();
    menuFor("Guide/Intro.md").click("Add to concepts");
    await settle();
    expect(dialog()).toEqual({ term: "Intro idea", def: "It is the first paragraph.", book: "Guide" });
    typeInto(field(".bookspaces-concepts-input"), "Intro idea!");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).toMatch(/- \*\*Intro idea!\*\* — It is the first paragraph\.\n$/);
  });

  it("falls back to the file name and an empty definition", async () => {
    const { app, menuFor } = await setup();
    await app.vault.modify(file(app, "Guide/Extra.md"), "- only a list\n");
    menuFor("Guide/Extra.md").click("Add to concepts");
    await settle();
    expect(dialog()).toEqual({ term: "Extra", def: "", book: "Guide" });
  });

  it("preselects nothing when the page is in more than one book", async () => {
    const { app, menuFor } = await setup();
    const nm = file(app, "Notes/BOOKSPACE.md");
    await app.vault.modify(nm, text(app, "Notes/BOOKSPACE.md")! + "- [[Intro]]\n");
    await loadBooks(app as never);
    menuFor("Guide/Intro.md").click("Add to concepts");
    await settle();
    expect(dialog().book).toBe("");
    expect(dialog().term).toBe("Intro idea");
  });

  it("still warns about a duplicate term and adds on the second click", async () => {
    const { app, menuFor } = await setup();
    await app.vault.modify(file(app, "Guide/Extra.md"), "# key\n\nA second key.\n");
    menuFor("Guide/Extra.md").click("Add to concepts");
    await settle();
    expect(modal!.querySelector(".bookspaces-concepts-warning")!.textContent).toBe("Already in Guide's concepts");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(btn(".bookspaces-concepts-submit").textContent).toBe("Add anyway");
    click(btn(".bookspaces-concepts-submit"));
    await settle();
    expect(text(app)).toMatch(/- \*\*key\*\* — A second key\.\n$/);
  });

  it("says so when the page cannot be read", async () => {
    const { app, menuFor } = await setup();
    app.vault.read = async () => {
      throw new Error("gone");
    };
    modal = null;
    menuFor("Guide/Intro.md").click("Add to concepts");
    await settle();
    expect(Notice.messages).toContain("Couldn't read Intro.md: gone");
    expect(modal).toBeNull();
  });

  it("is in the left-nav page menu and the Unsorted menu, not for stubs", async () => {
    const app = await conceptVault();
    const p = await mount(app, { root: "Guide" });
    rightClick(row(p, "Setup guide"));
    await settle();
    expect(lastMenu().titles.slice(0, 3)).toEqual(["Open", "Add to concepts", "Mark as read"]);
    rightClick(row(p, "Draft idea"));
    await settle();
    expect(lastMenu().titles).not.toContain("Add to concepts");
    rightClick(row(p, "Extra page"));
    await settle();
    expect(lastMenu().titles).toEqual(["Place under…", "Open", "Add to concepts"]);
    lastMenu().click("Add to concepts");
    await settle();
    expect(dialog().term).toBe("Extra page");
  });
});
