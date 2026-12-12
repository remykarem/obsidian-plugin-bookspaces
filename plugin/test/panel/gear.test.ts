// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { click } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Menu, Notice } from "../helpers/obsidian";
import { lastMenu, mount, q, resetWorld, rowTexts, settle, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const gear = async (p: Panel) => {
  click(q(p.el, ".bookspaces-options-btn")!);
  await settle();
  return lastMenu();
};
const manifest = (p: Panel) => p.app.vault.content(GUIDE)!;

describe("gear menu", () => {
  it("lists the options with their checked state, no expand-level choices", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const m = await gear(p);
    expect(m.entries.map((i) => (i.checked === null ? "" : i.checked ? "[x] " : "[ ] ") + i.title)).toEqual([
      "[x] Collapsible branches", "[x] Numbered chapters", "[x] Show unsorted pages", "[x] Show glossary", "[x] Show tags", "[x] Show quotes", "[x] Show concepts", "[x] Show related pages", "[x] Show relations", "[x] Show reading progress",
      "[ ] Tags display: Page title", "[x] Tags display: Deep title",
      "[x] New pages go next to the parent", "[ ] New pages go in the book root", "[ ] Ask where new pages go",
      "Import from other Bookspaces…",
      "Expand all", "Collapse all",
      "Add stub at end…", "Add part at end…", "Refresh titles from pages",
      "Open BOOKSPACE.md",
    ]);
    expect(m.titles.filter((t) => /level|start expanded|expand to/i.test(t))).toEqual([]);
  });

  it("shows unchecked toggles for a plain book, and no Expand/Collapse all", async () => {
    const p = await mount(makeVault({ guideFm: "" }), { root: "Guide" });
    const m = await gear(p);
    expect(m.find("Collapsible branches").checked).toBe(false);
    expect(m.find("Numbered chapters").checked).toBe(false);
    expect(m.titles).not.toContain("Collapse all");
  });

  it("a toggle writes frontmatter and the panel follows", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(manifest(p)).toContain("bookspaceNumbered: false");
    expect(p.el.querySelector(".bookspaces-number")).toBeNull();
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(manifest(p)).toContain("bookspaceNumbered: true");
    expect(p.el.querySelector(".bookspaces-number")).not.toBeNull();
  });

  it("'Show unsorted pages' writes show/hide and the Unsorted group follows", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Show unsorted pages");
    await settle();
    expect(manifest(p)).toContain("bookspaceUnsorted: hide");
    expect(p.el.querySelector(".bookspaces-unsorted")).toBeNull();
  });

  it("'Collapsible branches' off removes the chevrons", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Collapsible branches");
    await settle();
    expect(manifest(p)).toContain("bookspaceCollapsible: false");
    expect(p.el.querySelector(".bookspaces-chevron[data-icon]")).toBeNull();
  });

  it("a choice writes its value", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Ask where new pages go");
    await settle();
    expect(manifest(p)).toContain("bookspaceNewPages: ask");
    expect((await gear(p)).find("Ask where new pages go").checked).toBe(true);
  });

  it("Tags display writes bookspaceTagsDisplay and keeps the other keys", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const before = manifest(p);
    (await gear(p)).click("Tags display: Deep title");
    await settle();
    expect(manifest(p)).toContain("bookspaceTagsDisplay: deep");
    expect(manifest(p)).toContain("bookspaceCollapsible: true");
    expect(manifest(p).replace(/bookspaceTagsDisplay: deep\n/, "")).toContain(before.split("---")[1].trim().split("\n")[0]);
    expect((await gear(p)).find("Tags display: Deep title").checked).toBe(true);
  });

  it("adds bookspaceVersion when a book has none", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Courses/Math" });
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(app.vault.content("Courses/Math/BOOKSPACE.md")).toContain("bookspaceNumbered: true");
    expect(app.vault.content("Courses/Math/BOOKSPACE.md")).toContain("bookspaceVersion: 1");
  });

  it("is read-only for a newer format: Notice, nothing written, banner shown", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    expect(q(p.el, ".bookspaces-banner")?.textContent).toContain("format version 2");
    const before = manifest(p);
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(manifest(p)).toBe(before);
    expect(Notice.messages.some((m) => m.includes("newer format version"))).toBe(true);
  });

  it("includes Refresh titles from pages, which asks before rewriting", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const m = await gear(p);
    expect(m.titles).toContain("Refresh titles from pages");
    const before = manifest(p);
    m.click("Refresh titles from pages");
    await settle();
    expect(manifest(p)).toBe(before); // a confirm modal is waiting (or nothing changed): never a silent write
  });

  it("Open BOOKSPACE.md opens the manifest", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Open BOOKSPACE.md");
    await settle();
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual([GUIDE]);
  });

  it("Add stub at end… does nothing when the prompt is cancelled", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const before = manifest(p);
    (await gear(p)).click("Add stub at end…");
    await settle();
    expect(manifest(p)).toBe(before);
    expect(Menu.shown).toHaveLength(1);
    expect(rowTexts(p)).toContain("Welcome");
  });
});
