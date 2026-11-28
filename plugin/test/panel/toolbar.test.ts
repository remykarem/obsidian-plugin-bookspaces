// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const prompt = vi.hoisted(() => ({ next: null as string | null, calls: [] as unknown[][] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  promptText: vi.fn(async (...a: unknown[]) => (prompt.calls.push(a), prompt.next)),
}));

import { clickAndSettle } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { MarkdownView } from "../helpers/obsidian";
import { filterInput, isHidden, mount, q, resetWorld, settle, type Panel } from "../helpers/panel";
import { BookspaceView } from "../../src/panel/view";
import { GlossaryView } from "../../src/glossary";
import { TagsView } from "../../src/tags";
import { WorkspaceLeaf } from "../helpers/obsidian";

beforeEach(() => {
  resetWorld();
  prompt.next = null;
  prompt.calls = [];
});

const IDS = ["child", "below", "stub", "separator", "part", "remove"];
const LABELS = ["Add child entry…", "Add entry below…", "Make stub", "Insert separator above", "Insert part above…", "Remove from Bookspace"];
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
  it("has six buttons in order, with tooltip, aria-label and clickable-icon styling", async () => {
    const p = await mountGuide();
    const buttons = Array.from(bar(p).querySelectorAll<HTMLElement>(".bookspaces-action-btn"));
    expect(buttons.map((b) => b.getAttribute("data-action"))).toEqual(IDS);
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(LABELS);
    expect(buttons.map((b) => b.getAttribute("title"))).toEqual(LABELS);
    expect(buttons.every((b) => b.classList.contains("clickable-icon") && b.getAttribute("data-icon"))).toBe(true);
  });

  it("sits directly above the filter box inside the header", async () => {
    const p = await mountGuide();
    expect(bar(p).nextElementSibling).toBe(q(p.el, ".bookspaces-filter-wrap"));
  });

  it("is all disabled with no page open", async () => {
    const p = await mountGuide();
    expect(states(p)).toEqual(Array(6).fill(false));
  });

  it("enables the entry's actions for the open page, disables a page outside the book", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    expect(states(p)).toEqual(Array(6).fill(true));
    await openPage(p, "Guide/Advanced.md");
    expect(states(p)).toEqual([true, true, true, false, false, true]);
    await openPage(p, "Guide/Extra.md"); // Unsorted: not an entry
    expect(states(p)).toEqual(Array(6).fill(false));
    p.app.vault.seed("Loose.md", "# Loose"); // in no book
    await openPage(p, "Loose.md");
    expect(states(p)).toEqual(Array(6).fill(false));
  });

  it("disables on Glossary, Tags, Page glossary and non-Markdown views, and follows the active leaf live", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    for (const view of [Object.create(GlossaryView.prototype), Object.create(TagsView.prototype), { getViewType: () => "bookspaces-page-glossary" }, { getViewType: () => "canvas" }]) {
      p.app.workspace.activeView = view;
      p.app.workspace.trigger("active-leaf-change");
      await settle();
      expect(states(p)).toEqual(Array(6).fill(false));
      await openPage(p, "Guide/setup.md");
      expect(states(p)).toEqual(Array(6).fill(true));
    }
  });

  it("is disabled but still shown for a read-only book", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    await openPage(p, "Guide/setup.md");
    expect(isHidden(bar(p))).toBe(false);
    expect(states(p)).toEqual(Array(6).fill(false));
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
    expect(states(p)).toEqual(Array(6).fill(true));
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
    expect(states(p)).toEqual(Array(6).fill(true));
  });

  it("a click on a disabled button does nothing", async () => {
    const p = await mountGuide();
    const before = manifest(p);
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).toBe(before);
  });
});

describe("toolbar actions edit the manifest like the menu items", () => {
  it("Add child entry…", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Kid";
    await clickAndSettle(btn(p, "child"));
    expect(manifest(p)).toMatch(/- \[Setup guide\]\(\.\/setup\.md\)\n\s+- Kid\n/);
    expect(prompt.calls[0][1]).toBe('New entry under "Setup guide"');
  });

  it("Add entry below…", async () => {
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

  it("Insert separator above", async () => {
    const p = await mountGuide();
    const count = manifest(p).split("\n").filter((l) => l === "---").length;
    await openPage(p, "Guide/setup.md");
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p).split("\n").filter((l) => l === "---")).toHaveLength(count + 1);
  });

  it("Insert part above…", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    prompt.next = "Fresh";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/# Fresh\n[\s\S]*- \[Setup guide\]/);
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
    await openPage(p, "Guide/later.md");
    expect(states(p)).toEqual(Array(6).fill(true));
    await clickAndSettle(btn(p, "remove"));
    expect(states(p)).toEqual(Array(6).fill(false));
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
