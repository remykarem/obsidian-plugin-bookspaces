// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const prompt = vi.hoisted(() => ({ next: null as string | null, calls: [] as unknown[][] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  promptText: vi.fn(async (...a: unknown[]) => (prompt.calls.push(a), prompt.next)),
  pickFolder: vi.fn(async () => null),
  confirmDialog: vi.fn(async () => true),
}));
const pick = vi.hoisted(() => ({ calls: [] as string[][], root: "Notes" }));
vi.mock("../../src/bookCreation/bookPicker", async (orig) => ({
  ...(await orig<typeof import("../../src/bookCreation/bookPicker")>()),
  pickFromBooks: vi.fn(async (_a: unknown, books: { root: string }[]) => (pick.calls.push(books.map((b) => b.root)), books.find((b) => b.root === pick.root) ?? null)),
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { clickAndSettle, rightClick } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { MarkdownView, Menu, Notice, setPlatform } from "../helpers/obsidian";
import { filterInput, isHidden, mount, q, resetWorld, row, separators, settle, type Panel } from "../helpers/panel";
import { BookspaceView } from "../../src/panel/view";
import { GlossaryView } from "../../src/glossary";
import { TagsView } from "../../src/tags";
import { WorkspaceLeaf } from "../helpers/obsidian";

beforeEach(() => {
  resetWorld();
  prompt.next = null;
  prompt.calls = [];
  pick.calls = [];
});

const IDS = ["create", "below", "child", "stub", "separator", "part", "rename", "move", "remove", "more"];
const LABELS = ["Create page", "Add stub below…", "Add child stub…", "Make stub", "Insert separator below", "Insert part below…", "Rename…", "Move part to another Bookspace…", "Remove from Bookspace", "More actions"];
const ICONS = ["file-plus", "plus", "corner-down-right", "square-dashed", "separator-horizontal", "heading", "pencil", "folder-input", "trash-2", "more-horizontal"];
/** What stays on with no current entry: the four that act at the end of the book (More actions needs a page). */
const NO_ENTRY = [true, true, false, false, true, true, false, false, false, false];
const ALL_OFF = Array(10).fill(false);
/** A page or stub: everything but Move part (a Part heading only). */
const ALL_ON = [true, true, true, true, true, true, true, false, true, true];
const bar = (p: Panel) => q(p.el, ".bookspaces-entry-toolbar")!;
const btn = (p: Panel, id: string) => q(bar(p), `[data-action="${id}"]`)!;
const states = (p: Panel) => IDS.map((id) => btn(p, id).getAttribute("aria-disabled") === "false");
const manifest = (p: Panel) => p.app.vault.content(GUIDE)!;

/** Open a page in the editor the way Obsidian does. */
async function openPage(p: Panel, path: string): Promise<void> {
  const f = p.app.vault.getAbstractFileByPath(path) as any;
  p.app.workspace.activeView = new MarkdownView(f);
  p.app.workspace.open(f);
  await settle();
}
const mountGuide = () => mount(makeVault(), { root: "Guide" });

describe("entry action toolbar", () => {
  it("has ten buttons in order, with tooltip, aria-label and clickable-icon styling", async () => {
    const p = await mountGuide();
    const buttons = Array.from(bar(p).querySelectorAll<HTMLElement>(".bookspaces-action-btn"));
    expect(buttons.map((b) => b.getAttribute("data-action"))).toEqual(IDS);
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(LABELS);
    expect(buttons.map((b) => b.getAttribute("title"))).toEqual(LABELS);
    expect(buttons.every((b) => b.classList.contains("clickable-icon"))).toBe(true);
    expect(buttons.map((b) => b.getAttribute("data-icon"))).toEqual(ICONS);
  });

  it("sits directly above the filter box inside the header", async () => {
    const p = await mountGuide();
    expect(bar(p).nextElementSibling).toBe(q(p.el, ".bookspaces-filter-wrap"));
  });

  it("with no page open only Create page, Add stub below, separator and part are on", async () => {
    const p = await mountGuide();
    expect(states(p)).toEqual(NO_ENTRY);
  });

  it("enables the entry's actions for the open page, disables a page outside the book", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    expect(states(p)).toEqual(ALL_ON);
    await openPage(p, "Guide/Advanced.md"); // nested: separator and part go below its top-level ancestor
    expect(states(p)).toEqual([true, true, true, true, true, true, true, false, true, true]);
    await openPage(p, "Guide/Extra.md"); // Unsorted: not an entry
    expect(states(p)).toEqual(NO_ENTRY);
    p.app.vault.seed("Loose.md", "# Loose"); // in no book
    await openPage(p, "Loose.md");
    expect(states(p)).toEqual(NO_ENTRY);
  });

  it("disables on Glossary, Tags, Page glossary and non-Markdown views, and follows the active leaf live", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    for (const view of [Object.create(GlossaryView.prototype), Object.create(TagsView.prototype), { getViewType: () => "bookspaces-page-glossary" }, { getViewType: () => "canvas" }]) {
      p.app.workspace.activeView = view;
      p.app.workspace.trigger("active-leaf-change");
      await settle();
      expect(states(p)).toEqual(NO_ENTRY);
      await openPage(p, "Guide/setup.md");
      expect(states(p)).toEqual(ALL_ON);
    }
  });

  it("is disabled but still shown for a read-only book", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    await openPage(p, "Guide/setup.md");
    expect(isHidden(bar(p))).toBe(false);
    expect(states(p)).toEqual(ALL_OFF);
  });

  it("is hidden at the Bookspaces list level and when there are no books", async () => {
    const lib = await mount(makeVault(), { level: "library" });
    expect(isHidden(bar(lib))).toBe(true);
    resetWorld();
    const none = await mount(makeVault({ empty: true }));
    expect(isHidden(bar(none))).toBe(true);
    resetWorld();
    const book = await mountGuide();
    expect(isHidden(bar(book))).toBe(false);
  });

  it("updates when the book switches (the page belongs to another book)", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    await openPage(p, "Notes/Alpha note.md"); // the view follows the file to the Notes book
    expect(states(p)).toEqual(ALL_ON);
  });

  it("keeps filter text and focus when the toolbar updates", async () => {
    const p = await mountGuide();
    const input = filterInput(p);
    input.value = "set";
    input.dispatchEvent(new Event("input"));
    input.focus();
    p.app.workspace.activeView = new MarkdownView(p.app.vault.getAbstractFileByPath("Guide/setup.md") as any);
    p.app.workspace.trigger("active-leaf-change");
    await settle();
    expect(input.value).toBe("set");
    expect(document.activeElement).toBe(input);
    expect(states(p)).toEqual(ALL_ON);
  });

  it("a click on a disabled button does nothing", async () => {
    const p = await mountGuide();
    const before = manifest(p);
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).toBe(before);
  });
});

describe("toolbar actions edit the manifest like the menu items", () => {
  it("Add child stub…", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Kid";
    await clickAndSettle(btn(p, "child"));
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n\s+- Kid\n/);
    expect(prompt.calls[0][1]).toBe('New stub under "Setup guide"');
  });

  it("Add stub below…", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Sib";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n- Sib\n/);
  });

  it("Make stub", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    await clickAndSettle(btn(p, "stub"));
    expect(manifest(p)).not.toContain("setup.md");
    expect(manifest(p)).toContain("- Setup guide\n");
  });

  it("Insert separator below", async () => {
    const p = await mountGuide();
    const count = manifest(p).split("\n").filter((l) => l === "---").length;
    await openPage(p, "Guide/setup.md");
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p).split("\n").filter((l) => l === "---")).toHaveLength(count + 1);
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n\n---\n\n- Draft idea/);
  });

  it("Insert part below…", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Fresh";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n\n# Fresh\n\n- Draft idea/);
    expect(prompt.calls[0][1]).toBe("New part");
  });

  it("separator and part go after the entry's whole subtree", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/Basics.md"); // [[Basics]] with child [[Advanced]]
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p)).toMatch(/- \[\[Basics\]\]\n  - \[\[Advanced\]\]\n\n---\n\n- \[Later\]/);
    prompt.next = "Mid";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/\[\[Advanced\]\]\n\n# Mid\n\n---/);
  });

  it("a nested page: separator and part go after its top-level ancestor's subtree, never inside the list", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/Advanced.md"); // [[Basics]] > [[Advanced]]
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p)).toMatch(/- \[\[Basics\]\]\n  - \[\[Advanced\]\]\n\n---\n\n- \[Later\]/);
    prompt.next = "Mid";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/\[\[Advanced\]\]\n\n# Mid\n\n---/);
  });

  it("Remove from Bookspace", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/later.md");
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).not.toContain("later.md");
  });

  it("a cancelled prompt changes nothing", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    const before = manifest(p);
    prompt.next = null;
    await clickAndSettle(btn(p, "child"));
    expect(manifest(p)).toBe(before);
  });

  it("updates live after an edit: removing the open entry disables the toolbar", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/later.md"); // a `---` follows it, and another may still go below
    expect(states(p)).toEqual([true, true, true, true, true, true, true, false, true, true]);
    await clickAndSettle(btn(p, "remove"));
    expect(states(p)).toEqual(NO_ENTRY);
  });
});

describe("Create page", () => {
  it("below the open entry: names the file after the title, adds [[Title]] after it, opens the page", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    p.app.workspace.opened.length = 0;
    prompt.next = "Brand new";
    await clickAndSettle(btn(p, "create"));
    expect(p.app.vault.content("Guide/Brand new.md")).toBe("");
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n- \[\[Brand new\]\]\n- Draft idea/);
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Brand new.md"]);
    expect(prompt.calls[0][1]).toBe("New page");
  });

  it("never overwrites: a taken name gets a number", async () => {
    const p = await mountGuide();
    p.app.vault.seed("Guide/Brand new.md", "keep me");
    await openPage(p, "Guide/setup.md");
    prompt.next = "Brand new";
    await clickAndSettle(btn(p, "create"));
    expect(p.app.vault.content("Guide/Brand new.md")).toBe("keep me");
    expect(p.app.vault.content("Guide/Brand new 2.md")).toBe("");
    expect(manifest(p)).toContain("- [[Brand new 2]]");
  });

  it("goes after the subtree of an entry with children, as its sibling, in the part's folder", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/Basics.md");
    prompt.next = "Fresh page";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p)).toMatch(/- \[\[Basics\]\]\n  - \[\[Advanced\]\]\n- \[\[Fresh page\]\]\n- \[Later\]/);
    expect(p.app.vault.getAbstractFileByPath("Guide/Part One/Fresh page.md")).not.toBeNull();
  });

  it("with no current entry it appends to the end of the book", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/Extra.md"); // Unsorted
    prompt.next = "Last one";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p).trimEnd().endsWith("- [[Last one]]")).toBe(true);
    // The end of this book is inside "Part Two", so the page follows the usual part-folder rule.
    expect(p.app.vault.content("Guide/Part Two/Last one.md")).toBe("");
  });

  it("a cancelled folder pick (bookspaceNewPages: ask) leaves the manifest as it was", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceNewPages: ask" }), { root: "Guide" });
    await openPage(p, "Guide/setup.md");
    const before = manifest(p);
    prompt.next = "Nope";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p)).toBe(before);
    expect(p.app.vault.getAbstractFileByPath("Guide/Nope.md")).toBeNull();
  });

  it("a cancelled title creates nothing", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    const before = manifest(p);
    const files = p.app.vault.getMarkdownFiles().length;
    prompt.next = null;
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p)).toBe(before);
    expect(p.app.vault.getMarkdownFiles()).toHaveLength(files);
  });
});

describe("with no current entry the four add actions work at the end of the book", () => {
  it("Add stub below…, Insert separator below, Insert part below… append; the other three do nothing", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/Extra.md");
    prompt.next = "Tail";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p).trimEnd().endsWith("- Tail")).toBe(true);
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p).trimEnd().endsWith("- Tail\n\n---")).toBe(true);
    prompt.next = "Final";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p).trimEnd().endsWith("---\n\n# Final")).toBe(true);
    const before = manifest(p);
    for (const id of ["child", "stub", "remove"]) await clickAndSettle(btn(p, id));
    expect(manifest(p)).toBe(before);
  });

  it("an empty book: the four are on, the three are off, and each adds the first line", async () => {
    const app = makeVault();
    app.vault.seed(GUIDE, "---\nbookspaceVersion: 1\nbookspaceTitle: \"Guide\"\n---\n");
    const p = await mount(app, { root: "Guide" });
    expect(states(p)).toEqual(NO_ENTRY);
    prompt.next = "First";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p)).toMatch(/---\n\n?- First\n?$/);
    expect(states(p)).toEqual(NO_ENTRY);
  });

  it("Create page in an empty book adds the first entry and the page in the book root", async () => {
    const app = makeVault();
    app.vault.seed(GUIDE, "---\nbookspaceVersion: 1\nbookspaceTitle: \"Guide\"\n---\n");
    const p = await mount(app, { root: "Guide" });
    prompt.next = "Page one";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p).trimEnd().endsWith("- [[Page one]]")).toBe(true);
    expect(p.app.vault.content("Guide/Page one.md")).toBe("");
  });
});

describe("toolbar styles", () => {
  it("every bookspaces-* class the toolbar uses has a rule in styles.css", async () => {
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    const p = await mountGuide();
    const classes = new Set<string>();
    for (const el of [bar(p), ...Array.from(bar(p).querySelectorAll("*"))]) {
      for (const c of Array.from(el.classList)) if (c.startsWith("bookspaces-")) classes.add(c);
    }
    expect([...classes].sort()).toEqual(["bookspaces-action-btn", "bookspaces-entry-toolbar"]);
    for (const c of classes) expect(css).toContain(`.${c}`);
    expect(css).toMatch(/\.bookspaces-action-btn\.is-disabled/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-action-btn \{ min-width: 44px; min-height: 44px; \}/);
  });
});

describe("view shape guard", () => {
  it("BookspaceView, GlossaryView and TagsView define no method that replaces a View internal", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    for (const cls of [BookspaceView, GlossaryView, TagsView]) {
      expect(Object.getOwnPropertyNames(cls.prototype).filter((n) => INTERNAL.includes(n))).toEqual([]);
    }
    const v = new BookspaceView(new WorkspaceLeaf(makeVault()) as any);
    expect(Object.getOwnPropertyNames(v).filter((n) => INTERNAL.includes(n))).toEqual([]);
  });
});

describe("More actions", () => {
  const more = (p: Panel) => btn(p, "more");

  it("opens the same menu as a right-click on the page's row, under the button", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    Menu.reset();
    await clickAndSettle(more(p));
    const fromToolbar = Menu.last!;
    expect(fromToolbar.at).toEqual({ x: 0, y: 0 }); // happy-dom has no layout: the button's rect corner
    Menu.reset();
    rightClick(row(p, "Setup guide"));
    await settle();
    expect(fromToolbar.titles).toEqual(Menu.last!.titles);
    expect(fromToolbar.titles).toContain("Move up");
  });

  it("is disabled without a current page, and clicking it opens nothing", async () => {
    const p = await mountGuide();
    expect(more(p).getAttribute("aria-disabled")).toBe("true");
    Menu.reset();
    await clickAndSettle(more(p));
    await openPage(p, "Guide/Extra.md"); // Unsorted: not a row of the book
    expect(more(p).getAttribute("aria-disabled")).toBe("true");
    expect(Menu.shown).toHaveLength(0);
  });

  it("is available on a phone too", async () => {
    setPlatform("phone");
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    expect(more(p).getAttribute("aria-disabled")).toBe("false");
  });
});

describe("Rename…", () => {
  const sel = async (p: Panel, el: HTMLElement) => { await clickAndSettle(el); };

  it("a selected plain stub: the dialog rewrites just that line of BOOKSPACE.md", async () => {
    const p = await mountGuide();
    const before = manifest(p);
    await sel(p, row(p, "Draft idea"));
    prompt.next = "Better idea";
    await clickAndSettle(btn(p, "rename"));
    expect(prompt.calls[0].slice(1)).toEqual(["Rename stub", "Title", "Draft idea"]);
    expect(manifest(p)).toBe(before.replace("- Draft idea\n", "- Better idea\n"));
  });

  it("a cancelled dialog changes nothing", async () => {
    const p = await mountGuide();
    const before = manifest(p);
    await sel(p, row(p, "Draft idea"));
    await clickAndSettle(btn(p, "rename"));
    expect(manifest(p)).toBe(before);
  });

  it("a page: renames the file in its folder, keeping the extension; links follow", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Install: guide";
    await clickAndSettle(btn(p, "rename"));
    expect(prompt.calls[0].slice(1)).toEqual(["Rename page", "File name", "setup"]);
    expect(p.app.vault.getAbstractFileByPath("Guide/setup.md")).toBeNull();
    expect(p.app.vault.getAbstractFileByPath("Guide/Install guide.md")).not.toBeNull();
    expect(manifest(p)).toContain("(./Install guide.md)");
    expect(manifest(p)).not.toContain("setup.md");
    expect(states(p)).toEqual(ALL_ON);
  });

  it("a wikilinked page is renamed and its link follows", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/After.md");
    prompt.next = "Afterwards";
    await clickAndSettle(btn(p, "rename"));
    expect(p.app.vault.getAbstractFileByPath("Guide/Afterwards.md")).not.toBeNull();
    expect(manifest(p)).toContain("[[Afterwards]]");
  });

  it("a name already taken shows a Notice and renames nothing", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    const before = manifest(p);
    prompt.next = "later";
    await clickAndSettle(btn(p, "rename"));
    expect(Notice.messages).toContain('A file named "later" already exists in that folder.');
    expect(p.app.vault.getAbstractFileByPath("Guide/setup.md")).not.toBeNull();
    expect(manifest(p)).toBe(before);
  });

  it("the same name does nothing", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "setup";
    await clickAndSettle(btn(p, "rename"));
    expect(p.app.vault.getAbstractFileByPath("Guide/setup.md")).not.toBeNull();
    expect(Notice.messages).toEqual([]);
  });

  it("a selected Part renames its heading", async () => {
    const p = await mountGuide();
    await sel(p, row(p, "Part One"));
    prompt.next = "Chapter";
    await clickAndSettle(btn(p, "rename"));
    expect(manifest(p)).toContain("# Chapter\n");
  });

  it("is disabled on a separator and a missing-link stub, and does nothing", async () => {
    const p = await mountGuide();
    const before = manifest(p);
    await sel(p, separators(p)[0]);
    expect(btn(p, "rename").getAttribute("aria-disabled")).toBe("true");
    await clickAndSettle(btn(p, "rename"));
    await sel(p, row(p, "Ghost"));
    expect(btn(p, "rename").getAttribute("aria-disabled")).toBe("true");
    expect(prompt.calls).toHaveLength(0);
    expect(manifest(p)).toBe(before);
  });
});

describe("Move part to another Bookspace button", () => {
  const sel = async (_p: Panel, el: HTMLElement) => { await clickAndSettle(el); };
  it("is on for a selected Part (another writable Bookspace exists), off for pages, stubs, separators and no row", async () => {
    const p = await mountGuide();
    expect(btn(p, "move").getAttribute("aria-disabled")).toBe("true");
    await sel(p, row(p, "Part One"));
    expect(btn(p, "move").getAttribute("aria-disabled")).toBe("false");
    expect(btn(p, "move").getAttribute("data-icon")).toBe("folder-input");
    await sel(p, separators(p)[0]);
    expect(btn(p, "move").getAttribute("aria-disabled")).toBe("true");
    await sel(p, row(p, "Draft idea"));
    expect(btn(p, "move").getAttribute("aria-disabled")).toBe("true");
    await openPage(p, "Guide/setup.md");
    expect(btn(p, "move").getAttribute("aria-disabled")).toBe("true");
  });

  it("is off when the vault has no other writable Bookspace, and in a read-only book", async () => {
    const solo = await mount(makeVault({ onlyGuide: true }), { root: "Guide" });
    await sel(solo, row(solo, "Part One"));
    expect(btn(solo, "move").getAttribute("aria-disabled")).toBe("true");
    resetWorld();
    const ro = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    await sel(ro, row(ro, "Part One"));
    expect(btn(ro, "move").getAttribute("aria-disabled")).toBe("true");
  });

  it("clicking it offers the other Bookspaces, then moves the Part and its page files", async () => {
    const p = await mountGuide();
    await sel(p, row(p, "Part One"));
    await clickAndSettle(btn(p, "move"));
    expect(pick.calls[0]).not.toContain("Guide");
    expect(pick.calls[0]).toContain("Notes");
    expect(manifest(p)).not.toContain("# Part One");
    expect(p.app.vault.content("Notes/BOOKSPACE.md")).toContain("# Part One\n\n- [[Basics]]\n  - [[Advanced]]\n- [Later](./Part%20One/later.md)\n");
    expect(p.app.vault.getAbstractFileByPath("Notes/Part One/Basics.md")).not.toBeNull();
    expect(p.app.vault.getAbstractFileByPath("Guide/Basics.md")).toBeNull();
    expect(Notice.messages[Notice.messages.length - 1]).toMatch(/^Moved "Part One" to Notes/);
  });

  it("the Part's right-click menu has the same item, and the same enabled rule", async () => {
    const p = await mountGuide();
    rightClick(row(p, "Part One"));
    await settle();
    expect(Menu.last!.entries.find((e) => e.title === "Move part to another Bookspace…")!.disabled).toBe(false);
    const item = (m: typeof Menu.last) => m!.entries.find((e) => e.title === "Move part to another Bookspace…");
    resetWorld();
    const solo = await mount(makeVault({ onlyGuide: true }), { root: "Guide" });
    rightClick(row(solo, "Part One"));
    await settle();
    expect(item(Menu.last)!.disabled).toBe(true);
  });
});
