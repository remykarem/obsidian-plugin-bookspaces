// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { rightClick } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Notice, TFolder } from "../helpers/obsidian";
import { bodyEl, lastMenu, libraryRows, mount, resetWorld, row, separators, settle, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const open = () => mount(makeVault(), { root: "Guide" });
const manifest = (p: Panel) => p.app.vault.content(GUIDE)!;
const lines = (p: Panel) => manifest(p).split("\n");

/** Right-click, let the (async) menu build, and return the item titles with "x " before disabled ones. */
async function menuOf(el: HTMLElement): Promise<string[]> {
  rightClick(el);
  await settle();
  return lastMenu().entries.map((i) => (i.disabled ? "x " : "") + i.title);
}

describe("entry context menu", () => {
  it("linked entry: Open, moves, adds, Make stub, inserts, Remove", async () => {
    const p = await open();
    expect(await menuOf(row(p, "Setup guide"))).toEqual([
      "Open", "Add to concepts", "Mark as read", "Move up", "Move down", "Indent", "x Outdent", "Move to…",
      "Create page", "Add stub below…", "Add child stub…", "Rename…", "Make stub",
      "Insert separator below", "Insert part below…", "Remove from Bookspace",
    ]);
    expect(lastMenu().find("Remove from Bookspace").warning).toBe(true);
  });

  it("disables moves that are not possible (first entry, nested entry)", async () => {
    const p = await open();
    expect(await menuOf(row(p, "Welcome"))).toEqual(expect.arrayContaining(["x Move up", "x Indent", "x Outdent"]));
    expect(await menuOf(row(p, "Advanced"))).toEqual(expect.arrayContaining(["Outdent", "x Indent", "x Insert separator below", "x Insert part below…"]));
  });

  it("stub entry offers Create page for this stub and Link to existing page, not Open or Make stub", async () => {
    const p = await open();
    const titles = await menuOf(row(p, "Draft idea"));
    expect(titles).toEqual(expect.arrayContaining(["Create page", "Create page for this stub", "Link to existing page…"]));
    expect(titles).not.toContain("Open");
    expect(titles).not.toContain("Make stub");
  });

  it("missing link offers Create page for this stub and Link to existing page", async () => {
    const p = await open();
    expect(await menuOf(row(p, "Ghost"))).toEqual(expect.arrayContaining(["Create page for this stub", "Link to existing page…", "Make stub"]));
  });

  it("Unsorted page: Place under…, Open", async () => {
    const p = await open();
    expect(await menuOf(row(p, "Extra page"))).toEqual(["Place under…", "Open", "Add to concepts"]);
    lastMenu().click("Open");
    await settle();
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Extra.md"]);
  });

  it("a book newer than the plugin supports is read-only: no menu, a Notice", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    rightClick(row(p, "Welcome"));
    await settle();
    expect(Notice.messages.some((m) => m.includes("newer format version"))).toBe(true);
  });
});

describe("part and separator menus", () => {
  it("part menu", async () => {
    const p = await open();
    expect(await menuOf(row(p, "Part One"))).toEqual([
      "Rename part…", "Move part to another Bookspace…", "x Move up", "Move down", "Add stub here…", "Insert separator above", "Insert part above…",
      "Remove heading (keeps its pages)",
    ]);
    expect(await menuOf(row(p, "Part Two"))).toEqual(expect.arrayContaining(["Move up", "x Move down"]));
  });

  it("separator menu", async () => {
    const p = await open();
    expect(await menuOf(separators(p)[0])).toEqual([
      "Move up", "Move down", "Insert separator above", "Insert part above…", "Remove separator",
    ]);
  });

  it("empty space: add at end, Refresh titles, then Expand/Collapse all", async () => {
    const p = await open();
    rightClick(bodyEl(p));
    expect(lastMenu().titles).toEqual([
      "Add stub at end…", "Add part at end…", "Refresh titles from pages", "Expand all", "Collapse all",
    ]);
  });

  it("right-click on a row does not also open the empty-space menu", async () => {
    const p = await open();
    await menuOf(row(p, "Welcome"));
    const { Menu } = await import("../helpers/obsidian");
    expect(Menu.shown).toHaveLength(1);
  });
});

describe("menu actions rewrite BOOKSPACE.md", () => {
  it("Move up on an entry swaps it with the one above", async () => {
    const p = await open();
    const before = lines(p);
    await menuOf(row(p, "Setup guide"));
    lastMenu().click("Move up");
    await settle();
    const after = lines(p);
    const i = before.indexOf("- [[Intro]]");
    expect(after.slice(i, i + 2)).toEqual(["- [Setup guide](./setup.md)", "- [[Intro]]"]);
    expect(after).toHaveLength(before.length);
  });

  it("Move up on a part moves the whole part before the previous one", async () => {
    const p = await open();
    await menuOf(row(p, "Part Two"));
    lastMenu().click("Move up");
    await settle();
    const text = manifest(p);
    expect(text.indexOf("# Part Two")).toBeLessThan(text.indexOf("# Part One"));
    expect(text.indexOf("[[Intro|Hello alias]]")).toBeLessThan(text.indexOf("# Part One"));
  });

  it("Move down on a separator changes its position", async () => {
    const p = await open();
    const before = lines(p);
    await menuOf(separators(p)[1]);
    lastMenu().click("Move down");
    await settle();
    expect(lines(p)).not.toEqual(before);
    expect(lines(p).filter((l) => l === "---")).toHaveLength(before.filter((l) => l === "---").length);
  });

  it("Insert separator below adds a --- line after the entry", async () => {
    const p = await open();
    const count = lines(p).filter((l) => l === "---").length;
    await menuOf(row(p, "Setup guide"));
    lastMenu().click("Insert separator below");
    await settle();
    expect(lines(p).filter((l) => l === "---")).toHaveLength(count + 1);
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n\n---\n\n- Draft idea/);
    expect(separators(p)).toHaveLength(3);
  });

  it("Remove from Bookspace deletes the entry's line", async () => {
    const p = await open();
    await menuOf(row(p, "Later"));
    lastMenu().click("Remove from Bookspace");
    await settle();
    expect(manifest(p)).not.toContain("later.md");
  });

  it("Make stub turns a link into plain text", async () => {
    const p = await open();
    await menuOf(row(p, "Setup guide"));
    lastMenu().click("Make stub");
    await settle();
    expect(lines(p)).toContain("- Setup guide");
  });

  it("Create page for this stub on a stub makes a page named after the title and opens it", async () => {
    const p = await open();
    await menuOf(row(p, "Draft idea"));
    lastMenu().click("Create page for this stub");
    await settle();
    expect(p.app.vault.content("Guide/Draft idea.md")).toBe("");
    expect(lines(p)).toContain("- [[Draft idea]]");
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Draft idea.md"]);
  });

  it("Create page for this stub on a missing link creates the page its link points to; the link text is unchanged", async () => {
    const p = await open();
    await menuOf(row(p, "Ghost"));
    lastMenu().click("Create page for this stub");
    await settle();
    expect(p.app.vault.getAbstractFileByPath("Guide/ghost.md")).not.toBeNull();
    expect(lines(p)).toContain("- [Ghost](./ghost.md)");
    expect(row(p, "Ghost").classList.contains("is-stub-missing")).toBe(false);
  });

  it("refuses an edit when the file changed since the panel was drawn", async () => {
    const p = await open();
    await menuOf(row(p, "Setup guide"));
    const item = lastMenu();
    await p.app.vault.modify(p.app.vault.getAbstractFileByPath(GUIDE) as never, manifest(p).replace("Setup guide", "Setup guide edited"));
    const edited = manifest(p);
    item.click("Move up");
    await settle();
    expect(manifest(p)).toBe(edited);
    expect(Notice.messages.some((m) => m.includes("changed since the panel was drawn"))).toBe(true);
  });
});

describe("Library row menu", () => {
  it("offers Open book and Reveal in Files; Reveal highlights the folder in the explorer", async () => {
    const app = makeVault();
    const revealed: unknown[] = [];
    app.workspace.leaves.set("file-explorer", [{ view: { revealInFolder: (f: unknown) => revealed.push(f) } }]);
    const p = await mount(app, { level: "library" });
    rightClick(libraryRows(p)[0]);
    expect(lastMenu().titles).toEqual(["Open book", "Reveal in Files"]);
    lastMenu().click("Reveal in Files");
    await settle();
    expect(revealed).toHaveLength(1);
    expect(revealed[0]).toBeInstanceOf(TFolder);
    expect((revealed[0] as TFolder).path).toBe("Guide");
  });

  it("explains with a Notice when the Files view is not open", async () => {
    const p = await mount(makeVault(), { level: "library" });
    rightClick(libraryRows(p)[0]);
    lastMenu().click("Reveal in Files");
    await settle();
    expect(Notice.messages).toEqual(["Open the Files view to reveal this folder."]);
  });

  it("Open book opens that book", async () => {
    const p = await mount(makeVault(), { level: "library" });
    rightClick(libraryRows(p)[1]);
    lastMenu().click("Open book");
    await settle();
    expect(p.el.querySelector(".bookspaces-title")!.textContent).toBe("Notes");
  });
});
