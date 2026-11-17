// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { click } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Menu, Notice } from "../helpers/obsidian";
import { lastMenu, mount, q, resetWorld, rowTexts, settle, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const gear = async (p: Panel) => {
  click(q(p.el, ".syllabus-options-btn")!);
  await settle();
  return lastMenu();
};
const manifest = (p: Panel) => p.app.vault.content(GUIDE)!;

describe("gear menu", () => {
  it("lists the options with their checked state, no expand-level choices", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const m = await gear(p);
    expect(m.entries.map((i) => (i.checked === null ? "" : i.checked ? "[x] " : "[ ] ") + i.title)).toEqual([
      "[x] Collapsible branches", "[x] Numbered chapters", "[x] Show unsorted pages", "[x] Show glossary",
      "[x] New pages go next to the parent", "[ ] New pages go in the book root", "[ ] Ask where new pages go",
      "Expand all", "Collapse all",
      "Add entry at end…", "Add part at end…", "Refresh titles from pages",
      "Open SYLLABUS.md",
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
    expect(manifest(p)).toContain("syllabusNumbered: false");
    expect(p.el.querySelector(".syllabus-number")).toBeNull();
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(manifest(p)).toContain("syllabusNumbered: true");
    expect(p.el.querySelector(".syllabus-number")).not.toBeNull();
  });

  it("'Show unsorted pages' writes show/hide and the Unsorted group follows", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Show unsorted pages");
    await settle();
    expect(manifest(p)).toContain("syllabusUnsorted: hide");
    expect(p.el.querySelector(".syllabus-unsorted")).toBeNull();
  });

  it("'Collapsible branches' off removes the chevrons", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Collapsible branches");
    await settle();
    expect(manifest(p)).toContain("syllabusCollapsible: false");
    expect(p.el.querySelector(".syllabus-chevron[data-icon]")).toBeNull();
  });

  it("a choice writes its value", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Ask where new pages go");
    await settle();
    expect(manifest(p)).toContain("syllabusNewPages: ask");
    expect((await gear(p)).find("Ask where new pages go").checked).toBe(true);
  });

  it("adds syllabusVersion when a book has none", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Courses/Math" });
    (await gear(p)).click("Numbered chapters");
    await settle();
    expect(app.vault.content("Courses/Math/SYLLABUS.md")).toContain("syllabusNumbered: true");
    expect(app.vault.content("Courses/Math/SYLLABUS.md")).toContain("syllabusVersion: 1");
  });

  it("is read-only for a newer format: Notice, nothing written, banner shown", async () => {
    const p = await mount(makeVault({ guideFm: "syllabusVersion: 2" }), { root: "Guide" });
    expect(q(p.el, ".syllabus-banner")?.textContent).toContain("format version 2");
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

  it("Open SYLLABUS.md opens the manifest", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    (await gear(p)).click("Open SYLLABUS.md");
    await settle();
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual([GUIDE]);
  });

  it("Add entry at end… does nothing when the prompt is cancelled", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const before = manifest(p);
    (await gear(p)).click("Add entry at end…");
    await settle();
    expect(manifest(p)).toBe(before);
    expect(Menu.shown).toHaveLength(1);
    expect(rowTexts(p)).toContain("Welcome");
  });
});
