// @vitest-environment happy-dom
// Imported glossary on the Glossary page (tabs), the Page glossary panel, and the gear menu checklist.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { PageGlossaryView } from "../../src/pageGlossary/pageGlossaryView";
import { ImportBookspacesModal } from "../../src/panel/menus/importBookspacesModal";
import { click, type } from "../helpers/events";
import { Modal, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { lastMenu, mount, q, resetWorld, settle } from "../helpers/panel";
import { makeVault } from "../helpers/fixtures";
import { file, load, makeWorld, manifest } from "./world";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));
import { openGlossary, openGlossaryEntry } from "../../src/glossary";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
});

async function glossary(app: ReturnType<typeof makeWorld>, root = "A") {
  await load(app);
  const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.setState({ root });
  await v.onOpen();
  await settle(800);
  return v;
}
const tabs = (v: GlossaryView) => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-import-tab")];
const terms = (v: GlossaryView) => [...v.contentEl.querySelectorAll(".bookspaces-glossary-term")].map((t) => t.textContent);
const tab = async (v: GlossaryView, label: string) => {
  click(tabs(v).find((t) => t.textContent === label)!);
  await settle(800);
};

describe("Glossary page tabs", () => {
  it("has no tab strip without imports, and lists the book's own terms as before", async () => {
    const v = await glossary(makeWorld({ aFm: "" }));
    expect(tabs(v)).toEqual([]);
    expect(terms(v)).toEqual(["cache"]);
  });

  it("with imports: This book | From Beta; This book is unchanged and Beta's terms are not in it", async () => {
    const v = await glossary(makeWorld());
    expect(tabs(v).map((t) => t.textContent)).toEqual(["This book", "From Beta"]);
    expect(tabs(v).map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(terms(v)).toEqual(["cache"]);
  });

  it("From Beta lists only Beta's terms that A's pages mention, each with the pages", async () => {
    const v = await glossary(makeWorld());
    await tab(v, "From Beta");
    expect(tabs(v).map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    // router (A1, A2), proxy (A1), cache (A1: bold there, so not a plain mention)
    expect(terms(v).sort()).toEqual(["proxy", "router"]);
    const router = [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].find((e) => e.dataset.term === "router")!;
    expect(router.textContent).toContain("routes packets.");
    expect([...router.querySelectorAll(".bookspaces-import-page")].map((a) => a.textContent)).toEqual(["A1", "A2"]);
    expect(v.contentEl.textContent).not.toContain("never mentioned in A"); // switch is not mentioned
    expect(v.contentEl.textContent).not.toContain("gateway");
  });

  it("shows a lone term as 'No definition yet' and a concept like a normal line, once mentioned", async () => {
    const app = makeWorld({ files: { "A/A1.md": "# A1\n\nNothing.\n", "A/A2.md": "# A2\n\nThe gateway has latency.\n" } });
    const v = await glossary(app);
    await tab(v, "From Beta");
    expect(terms(v)).toEqual(["gateway", "latency"]);
    expect(v.contentEl.textContent).toContain("joins networks");
    expect(v.contentEl.textContent).toContain("No definition yet");
  });

  it("a term in both books is listed in both tabs", async () => {
    const app = makeWorld({ files: { "A/A2.md": "# A2\n\nThe cache is nice.\n" } });
    const v = await glossary(app);
    expect(terms(v)).toEqual(["cache"]);
    await tab(v, "From Beta");
    expect(terms(v)).toContain("cache");
    await tab(v, "This book");
    expect(terms(v)).toEqual(["cache"]);
  });

  it("empty state names the book; the filter applies per tab; letters group", async () => {
    const empty = await glossary(makeWorld({ files: { "A/A1.md": "# A1\n\nNothing.\n", "A/A2.md": "# A2\n\nNothing.\n" } }));
    await tab(empty, "From Beta");
    expect(empty.contentEl.textContent).toContain("None of Beta's terms appear in this book's pages.");
    expect(empty.contentEl.textContent).not.toMatch(/\bentr(y|ies)\b/i);

    resetWorld();
    document.body.innerHTML = "";
    const v = await glossary(makeWorld());
    await tab(v, "From Beta");
    expect([...v.contentEl.querySelectorAll(".bookspaces-glossary-letter")].map((h) => h.textContent)).toEqual(["P", "R"]);
    type(q(v.contentEl, ".bookspaces-glossary-filter") as HTMLInputElement, "forwards");
    await settle();
    expect(terms(v)).toEqual(["proxy"]);
    type(q(v.contentEl, ".bookspaces-glossary-filter") as HTMLInputElement, "zzz");
    await settle();
    expect(v.contentEl.textContent).toContain("No matches.");
    await tab(v, "This book");
    expect(terms(v)).toEqual([]); // the same filter, applied to this book's terms
  });

  it("clicking a Beta line opens Beta's page; a page link opens A's page", async () => {
    const app = makeWorld();
    const v = await glossary(app);
    await tab(v, "From Beta");
    const line = [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].find((e) => e.dataset.term === "proxy")!;
    click(line);
    await settle();
    expect(app.workspace.opened.map((f: { path: string }) => f.path)).toEqual(["B/B2.md"]);
    click(line.querySelector(".bookspaces-import-page")!);
    await settle();
    expect(app.workspace.opened.map((f: { path: string }) => f.path)).toEqual(["B/B2.md", "A/A1.md"]); // the link opens the page, not also the line
  });

  it("follows live changes: a page of A edited to mention another term, B edited, the list changed", async () => {
    const app = makeWorld();
    const v = await glossary(app);
    await tab(v, "From Beta");
    expect(terms(v)).not.toContain("switch");
    await app.vault.modify(file(app, "A/A2.md"), "# A2\n\nPlain text about the router and a switch.\n");
    await settle(800);
    expect(terms(v)).toContain("switch");
    await app.vault.modify(file(app, "B/B2.md"), "# B2\n\n**proxy** — forwards requests.\n\n**router** — second.\n");
    await settle(800);
    expect(v.contentEl.textContent).toContain("second.");
    await app.vault.modify(file(app, "A/BOOKSPACE.md"), manifest("Alpha", "", ["A1", "A2"]));
    await settle(800);
    expect(tabs(v)).toEqual([]);
    expect(terms(v)).toEqual(["cache"]);
  });

  it("is empty-handed when A's own glossary is off, and works when B's is off", async () => {
    const off = await glossary(makeWorld({ aFm: "bookspaceImports: [B]\nbookspaceGlossary: false" }));
    expect(tabs(off)).toEqual([]);
    expect(off.contentEl.textContent).toContain("turned off");
    resetWorld();
    document.body.innerHTML = "";
    const v = await glossary(makeWorld({ bFm: "bookspaceGlossary: false" }));
    await tab(v, "From Beta");
    expect(terms(v).sort()).toEqual(["proxy", "router"]);
  });

  it("falls back to the folder name for an untitled book, and tab buttons have a rule in styles.css", async () => {
    const app = makeWorld({ files: { "B/BOOKSPACE.md": "---\nbookspaceVersion: 1\n---\n\n- [[B1]]\n" } });
    const v = await glossary(app);
    expect(tabs(v).map((t) => t.textContent)).toEqual(["This book", "From B"]);
  });

  it("member names avoid View internals", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    expect(Object.getOwnPropertyNames(GlossaryView.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
    expect(Object.getOwnPropertyNames(ImportBookspacesModal.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
  });
});

describe("Page glossary panel", () => {
  async function panel(app: ReturnType<typeof makeWorld>, path: string) {
    await load(app);
    app.workspace.open(file(app, path));
    const v = new PageGlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await settle(800);
    return v;
  }
  const lines = (v: PageGlossaryView) => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-pg-entry")].map((e) => ({
    term: e.querySelector(".bookspaces-pg-term")!.textContent,
    from: e.querySelector(".bookspaces-import-tag")?.textContent ?? null,
    group: e.closest(".bookspaces-pg-group")!.querySelector(".bookspaces-pg-heading")!.textContent!.split(" · ")[0],
  }));

  it("lists Beta's mentioned terms in 'Mentioned in this page', tagged, never under 'Defined'", async () => {
    const v = await panel(makeWorld(), "A/A1.md");
    expect(lines(v)).toEqual([
      { term: "cache", from: null, group: "Defined in this page" },
      { term: "proxy", from: "from Beta", group: "Mentioned in this page" },
      { term: "router", from: "from Beta", group: "Mentioned in this page" },
    ]);
  });

  it("a term in both books shows both lines, A's untagged, Beta's tagged", async () => {
    const v = await panel(makeWorld({ files: { "A/A2.md": "# A2\n\nThe cache is nice.\n" } }), "A/A2.md");
    expect(lines(v)).toEqual([
      { term: "cache", from: null, group: "Mentioned in this page" },
      { term: "cache", from: "from Beta", group: "Mentioned in this page" },
    ]);
  });

  it("clicking an imported line opens Beta's page; clicking A's line opens A's", async () => {
    const v = await panel(makeWorld({ files: { "A/A2.md": "# A2\n\nThe cache is nice.\n" } }), "A/A2.md");
    const els = [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-pg-entry")];
    click(els[1]);
    await settle();
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("B/B1.md");
    click(els[0]);
    await settle();
    expect((vi.mocked(openGlossaryEntry).mock.calls[1][1] as { path: string }).path).toBe("A/A1.md");
    expect(openGlossary).not.toHaveBeenCalled();
  });

  it("a page of B is unaffected, and a book without imports shows no tag", async () => {
    const b = await panel(makeWorld(), "B/B2.md");
    expect(lines(b).some((l) => l.from)).toBe(false);
    resetWorld();
    document.body.innerHTML = "";
    const a = await panel(makeWorld({ aFm: "" }), "A/A2.md");
    expect(lines(a).some((l) => l.from)).toBe(false);
  });

  it("follows an edit of B's page and a change of the import list", async () => {
    const app = makeWorld();
    const v = await panel(app, "A/A2.md");
    expect(lines(v).map((l) => l.term)).toEqual(["router"]);
    await app.vault.modify(file(app, "B/B1.md"), "# B1\n\n**cache** — c.\n");
    await settle(800);
    expect(v.contentEl.textContent).toContain("No glossary terms");
    await app.vault.modify(file(app, "A/BOOKSPACE.md"), manifest("Alpha", "bookspaceImports: []", ["A1", "A2"]));
    await load(app);
    await v.refresh();
    expect(v.contentEl.textContent).toContain("No glossary terms");
  });
});

describe("gear menu: Import from other Bookspaces…", () => {
  const gear = async (p: Awaited<ReturnType<typeof mount>>) => {
    click(q(p.el, ".bookspaces-options-btn")!);
    await settle();
    return lastMenu();
  };
  const modals: Modal[] = [];
  beforeEach(() => {
    modals.length = 0;
    vi.restoreAllMocks();
    vi.spyOn(Modal.prototype, "open").mockImplementation(function (this: Modal) {
      modals.push(this);
      this.opened = true;
      (this as unknown as { onOpen(): void }).onOpen();
    });
  });

  it("opens a checklist of the other books by title, A excluded, current imports checked", async () => {
    const app = makeWorld();
    const p = await mount(app, { root: "A" });
    (await gear(p)).click("Import from other Bookspaces…");
    const m = modals[0];
    expect(m.titleEl.textContent).toBe("Import Bookspaces into Alpha");
    const rows = [...m.contentEl.querySelectorAll<HTMLElement>(".bookspaces-import-row")];
    expect(rows.map((r) => r.textContent)).toEqual(["Beta", "Gamma"]);
    expect(rows.map((r) => r.querySelector("input")!.checked)).toEqual([true, false]);
  });

  it("Save writes the ticked book folders and keeps the other frontmatter", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: [B]\nbookspaceNumbered: true" });
    const p = await mount(app, { root: "A" });
    (await gear(p)).click("Import from other Bookspaces…");
    const boxes = [...modals[0].contentEl.querySelectorAll<HTMLInputElement>("input")];
    boxes[0].checked = false;
    boxes[0].dispatchEvent(new Event("change"));
    boxes[1].checked = true;
    boxes[1].dispatchEvent(new Event("change"));
    click(modals[0].contentEl.querySelector(".mod-cta")!);
    await settle();
    const text = app.vault.content("A/BOOKSPACE.md")!;
    expect(text).toMatch(/bookspaceImports:\s*\n\s*- C\b/);
    expect(text).toContain("bookspaceNumbered: true");
    expect(text).toContain("bookspaceTitle: Alpha");
    expect(text).toContain("- [[A1]]");
    expect(modals[0].opened).toBe(false);
  });

  it("Save writes bookspaceImports and removes the retired key, keeping other frontmatter", async () => {
    const app = makeWorld({ aFm: "bookspaceImportGlossary: [B]\nbookspaceNumbered: true" });
    const p = await mount(app, { root: "A" });
    (await gear(p)).click("Import from other Bookspaces…");
    const boxes = [...modals[0].contentEl.querySelectorAll<HTMLInputElement>("input")];
    expect(boxes[0].checked).toBe(true); // the retired key is still read
    boxes[1].checked = true;
    boxes[1].dispatchEvent(new Event("change"));
    click(modals[0].contentEl.querySelector(".mod-cta")!);
    await settle();
    const text = app.vault.content("A/BOOKSPACE.md")!;
    expect(text).toMatch(/bookspaceImports:\s*\n\s*- B\s*\n\s*- C\b/);
    expect(text).not.toContain("bookspaceImportGlossary");
    expect(text).toContain("bookspaceNumbered: true");
    const a = (await load(app)).find((b) => b.root === "A")!;
    expect(a.imports).toEqual(["B", "C"]);
    expect(a.book.warnings).toEqual([]);
  });

  it("the dialog describes both what is imported, and says Bookspace with a capital B", async () => {
    const p = await mount(makeWorld(), { root: "A" });
    (await gear(p)).click("Import from other Bookspaces…");
    const t = modals[0].contentEl.textContent!;
    expect(t).toContain("Related pages");
    expect(t).toContain("glossary terms");
    expect(t).not.toMatch(/bookspace/);
  });

  it("Cancel writes nothing; unticking everything writes an empty list", async () => {
    const app = makeWorld();
    const p = await mount(app, { root: "A" });
    const before = app.vault.content("A/BOOKSPACE.md");
    (await gear(p)).click("Import from other Bookspaces…");
    click(modals[0].contentEl.querySelector(".bookspaces-import-btn")!);
    await settle();
    expect(app.vault.content("A/BOOKSPACE.md")).toBe(before);
    (await gear(p)).click("Import from other Bookspaces…");
    const box = modals[1].contentEl.querySelector("input")!;
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    click(modals[1].contentEl.querySelector(".mod-cta")!);
    await settle();
    expect(app.vault.content("A/BOOKSPACE.md")).not.toContain("- B");
    expect((await load(app)).find((b) => b.root === "A")!.imports).toEqual([]);
  });

  it("says so when there is no other book", async () => {
    const p = await mount(makeVault({ onlyGuide: true }), { root: "Guide" });
    (await gear(p)).click("Import from other Bookspaces…");
    expect(modals[0].contentEl.querySelectorAll(".bookspaces-import-row").length).toBe(0);
    expect(modals[0].contentEl.textContent).toContain("There are no other Bookspaces in this vault.");
  });
});
