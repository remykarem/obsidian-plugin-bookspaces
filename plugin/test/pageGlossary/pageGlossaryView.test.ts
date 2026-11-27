// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownView, WorkspaceLeaf as FakeLeaf, iconIds, setPlatform } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));
import { openGlossary, openGlossaryEntry } from "../../src/glossary";
import { PageGlossaryView } from "../../src/pageGlossary/pageGlossaryView";
import { VIEW_TYPE_PAGE_GLOSSARY, openInPlace, pageGlossaryIcon, PAGE_GLOSSARY_ICON } from "../../src/pageGlossary/pageGlossaryOpen";
import { registerPageGlossary } from "../../src/pageGlossary";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
});
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

async function vault() {
  const app = makeVault();
  const w = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await w("Guide/Intro.md", "# Welcome\n\nA **cache** is fast storage. The load balancer sits in front. Also the router.\n");
  await w("Guide/Basics.md", "# Basics\n\nA **load balancer** spreads work. The cache helps. **router** — one.\n");
  await w("Guide/Advanced.md", "# Advanced\n\n**router** — two.\n");
  await w("Guide/setup.md", "# Setup\n\nNothing bold; plain `cache` in code.\n");
  return app;
}

async function mountView(app: FakeApp, open?: string) {
  if (open) app.workspace.open(file(app, open));
  const view = new PageGlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(view.contentEl);
  await view.onOpen();
  await settle(600);
  return view;
}
const groups = (v: PageGlossaryView) =>
  [...v.contentEl.querySelectorAll(".bookspaces-pg-group")].map((g) => ({
    heading: g.querySelector(".bookspaces-pg-heading")!.textContent,
    terms: [...g.querySelectorAll(".bookspaces-pg-term")].map((t) => t.textContent),
  }));
const text = (v: PageGlossaryView) => v.contentEl.textContent;
const entry = (v: PageGlossaryView, key: string) => v.contentEl.querySelector<HTMLElement>(`.bookspaces-pg-entry[data-term="${key}"]`)!;

describe("Page glossary view", () => {
  it("identifies itself and uses the shared icon", async () => {
    const v = await mountView(await vault());
    expect(v.getViewType()).toBe("bookspaces-page-glossary");
    expect(v.getDisplayText()).toBe("Page glossary");
    expect(v.getIcon()).toBe(PAGE_GLOSSARY_ICON);
    expect(typeof v.getIcon()).toBe("string");
  });

  it("shows Defined in this page and Mentioned in this page, with counts, sorted, no repeats", async () => {
    const v = await mountView(await vault(), "Guide/Intro.md");
    expect(groups(v)).toEqual([
      { heading: "Defined in this page · 1", terms: ["cache"] },
      { heading: "Mentioned in this page · 2", terms: ["load balancer", "router"] },
    ]);
    expect(entry(v, "cache").textContent).toContain("is fast storage");
  });

  it("lists an entry like the main Glossary: **term** — sentence, with the term in bold in the sentence", async () => {
    const v = await mountView(await vault(), "Guide/Intro.md");
    const e = entry(v, "cache");
    expect(e.textContent!.startsWith("cache — ")).toBe(true);
    expect(e.querySelector(".bookspaces-pg-text strong")?.textContent?.toLowerCase()).toBe("cache");
  });

  it("hides an empty group", async () => {
    const v = await mountView(await vault(), "Guide/Advanced.md");
    expect(groups(v).map((g) => g.heading)).toEqual(["Defined in this page · 1"]);
  });

  it("shows +N more for a term defined on other pages, and the first definition", async () => {
    const v = await mountView(await vault(), "Guide/Intro.md");
    const r = entry(v, "router");
    expect(r.textContent).toContain("one.");
    expect(r.querySelector(".bookspaces-pg-more")!.textContent).toContain("+1 more");
    expect(entry(v, "cache").querySelector(".bookspaces-pg-more")).toBeNull();
  });

  it("does not count terms in code as mentions, and says so when nothing is left", async () => {
    const v = await mountView(await vault(), "Guide/setup.md");
    expect(text(v)).toBe("No glossary terms on this page");
  });

  it("says to open a page when none is active", async () => {
    expect(text(await mountView(await vault()))).toBe("Open a page to see its glossary");
  });

  it("a page outside any book says so", async () => {
    const app = await vault();
    app.vault.seed("Loose.md", "A **cache** page.");
    expect(text(await mountView(app, "Loose.md"))).toBe("This page isn't in a book");
  });

  it("glossary off for the book", async () => {
    const app = makeVault({ guideFm: "bookspaceGlossary: false" });
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **cache** is fast.");
    expect(text(await mountView(app, "Guide/Intro.md"))).toBe("Glossary is off for this book");
  });

  it("follows the active page, and keeps the last Markdown page on a non-Markdown file", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    app.workspace.open(file(app, "Guide/Advanced.md"));
    await settle(600);
    expect(groups(v)[0].terms).toEqual(["router"]);
    const pdf = app.vault.seed("Guide/doc.pdf", "x");
    app.workspace.open(pdf);
    await settle(600);
    expect(groups(v)[0].terms).toEqual(["router"]);
  });

  it("goes empty when the shown page is deleted", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Advanced.md");
    app.workspace.open(null);
    await app.vault.delete(file(app, "Guide/Advanced.md"));
    await settle(600);
    expect(text(v)).toBe("Open a page to see its glossary");
  });

  it("updates when the page is edited", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **cache** is fast. Nothing else.\n");
    await settle(900);
    expect(groups(v)).toEqual([{ heading: "Defined in this page · 1", terms: ["cache"] }]);
  });

  it("updates when the glossary changes on another page", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    await app.vault.modify(file(app, "Guide/Extra.md"), "# Extra\n\nA **fast** thing.\n");
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **cache** is fast. The router is here.\n");
    await settle(900);
    await app.vault.modify(file(app, "Guide/Extra.md"), "# Extra\n\nA **router** — three.\n");
    await settle(900);
    expect(entry(v, "router").querySelector(".bookspaces-pg-more")!.textContent).toContain("+2 more");
  });

  it("follows a book option change", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    await app.vault.process(file(app, "Guide/BOOKSPACE.md"), (t) => t.replace("bookspaceNumbered: true", "bookspaceGlossary: false"));
    await settle(900);
    expect(text(v)).toBe("Glossary is off for this book");
  });

  it("shows terms even when the term marks setting is off", async () => {
    const app = await vault();
    const { termMarksFor } = await import("../../src/termMarks/termMarksSettings");
    termMarksFor(app as never).set({ enabled: false });
    expect(groups(await mountView(app, "Guide/Intro.md")).length).toBe(2);
  });
});

describe("clicking an entry", () => {
  it("a term defined on this page opens that definition in place", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    entry(v, "cache").click();
    await settle(50);
    const call = vi.mocked(openGlossaryEntry).mock.calls[0];
    expect((call[1] as { path: string }).path).toBe("Guide/Intro.md");
    expect(openGlossary).not.toHaveBeenCalled();
  });

  it("a term defined on one other page opens that page", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    entry(v, "load balancer").click();
    await settle(50);
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("Guide/Basics.md");
  });

  it("a term defined on several pages opens the Glossary at the term", async () => {
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    entry(v, "router").click();
    await settle(50);
    expect(openGlossary).toHaveBeenCalledWith(app, "Guide", "router");
  });

  it("on a phone the right drawer closes after a click", async () => {
    setPlatform("phone");
    const app = await vault();
    const v = await mountView(app, "Guide/Intro.md");
    entry(v, "router").click();
    await settle(50);
    expect(app.workspace.rightSplit.collapsed).toBe(1);
  });
});

describe("opening in place", () => {
  it("uses the tab already showing the page, else falls back", async () => {
    const app = await vault();
    const f = file(app, "Guide/Intro.md");
    const openFile = vi.fn(async () => {});
    app.workspace.leaves.set("markdown", [{ view: new MarkdownView(file(app, "Guide/Basics.md")), openFile: vi.fn() }, { view: new MarkdownView(f), openFile }]);
    await openInPlace(app as never, f, { line: 2 });
    expect(openFile).toHaveBeenCalledWith(f, { eState: { line: 2 } });
    expect(app.workspace.activated).toHaveLength(1);
    app.workspace.leaves.set("markdown", []);
    await openInPlace(app as never, f);
    expect(app.workspace.opened).toEqual([f]);
  });
});

describe("opening the panel", () => {
  it("registers the view only: no command and no ribbon icon", () => {
    const calls = { view: [] as string[], cmd: 0, ribbon: 0 };
    registerPageGlossary({
      app: { workspace: { onLayoutReady: () => {}, on: () => ({}) } },
      registerEvent: () => {},
      register: () => {},
      registerView: (t: string) => calls.view.push(t),
      addCommand: () => calls.cmd++,
      addRibbonIcon: () => calls.ribbon++,
    } as never);
    expect(calls.view).toEqual(["bookspaces-page-glossary"]);
    expect(calls.cmd).toBe(0);
    expect(calls.ribbon).toBe(0);
  });

  it("icon: book-a, else book-open-text, else book-open", () => {
    const saved = [...iconIds];
    iconIds.splice(0, iconIds.length, "lucide-book-a", "lucide-book-open-text");
    expect(pageGlossaryIcon()).toBe("book-a");
    iconIds.splice(0, iconIds.length, "lucide-book-open-text");
    expect(pageGlossaryIcon()).toBe("book-open-text");
    iconIds.splice(0, iconIds.length);
    expect(pageGlossaryIcon()).toBe("book-open");
    iconIds.splice(0, iconIds.length, ...saved);
  });
});

describe("shape guard (Obsidian's open() broke on this view once)", () => {
  // Obsidian View/ItemView/Component members our own fields must never shadow.
  const RESERVED = ["file", "source", "scope", "navigation", "icon", "app", "leaf", "containerEl", "contentEl", "headerEl", "titleEl", "actionsEl", "inlineTitleEl", "closeable", "hoverPopover", "load", "unload", "onload", "onunload", "open", "close", "onOpen", "onClose", "_loaded", "_children", "_events"];
  it("has no own property named like an Obsidian view member, and no onload/onResize override", () => {
    const v = new PageGlossaryView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    const own = Object.getOwnPropertyNames(v).filter((n) => !["app", "leaf", "contentEl", "containerEl", "refs"].includes(n));
    expect(own.filter((n) => RESERVED.includes(n))).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(PageGlossaryView.prototype, "onload")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(PageGlossaryView.prototype, "onResize")).toBe(false);
  });

  it("defines no method that replaces an internal View method (a method named `open` once left the tab unattached)", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    const methods = Object.getOwnPropertyNames(PageGlossaryView.prototype);
    expect(methods.filter((n) => INTERNAL.includes(n))).toEqual([]);
  });

  it("has getState/setState like the other views", async () => {
    const v = new PageGlossaryView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);
    expect(v.getState()).toEqual({});
    await expect(v.setState({ x: 1 }, {} as never)).resolves.toBeUndefined();
  });
});
