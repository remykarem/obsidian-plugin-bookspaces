// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { click, type as typeInto } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import {
  bodyEl, filterInput, isHidden, mount, q, resetWorld, row, rowTexts, rows, separators, settle, title,
} from "../helpers/panel";
import type { TFile } from "obsidian";

beforeEach(resetWorld);

const file = (app: ReturnType<typeof makeVault>, path: string) => app.vault.getAbstractFileByPath(path) as TFile;
const num = (r: HTMLElement) => q(r, ".bookspaces-number")?.textContent;

describe("Book level", () => {
  it("shows the title and the rows in order, with separators", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect(title(p)).toBe("Guide");
    expect(rowTexts(p)).toEqual([
      "Welcome", "Setup guide", "Draft idea", "Ghost", "---",
      "Part One", "Basics Live", "Advanced", "Later", "---",
      "After", "Part Two", "Hello alias",
    ]);
    expect(separators(p)).toHaveLength(2);
  });

  it("numbers parts, entries, children and entries after a separator when bookspaceNumbered", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect(["Welcome", "Draft idea", "Part One", "Basics Live", "Advanced", "Later", "After", "Part Two", "Hello alias"].map((t) => num(row(p, t))))
      .toEqual(["1", "3", "5", "5.1", "5.1.1", "5.2", "6", "7", "7.1"]);
  });

  it("has no numbers when bookspaceNumbered is off", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceCollapsible: true" }), { root: "Guide" });
    expect(bodyEl(p).querySelector(".bookspaces-number")).toBeNull();
  });

  it("greys stubs and marks a missing link with a warning", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect([...row(p, "Draft idea").classList]).toEqual(expect.arrayContaining(["is-stub", "is-stub-draft"]));
    const ghost = row(p, "Ghost");
    expect([...ghost.classList]).toEqual(expect.arrayContaining(["is-stub", "is-stub-missing"]));
    expect(q(ghost, ".bookspaces-warn")?.getAttribute("data-icon")).toBe("alert-triangle");
    expect(row(p, "Setup guide").classList.contains("is-stub")).toBe(false);
  });

  it("clicking a stub or missing link opens nothing; a missing link also explains with a Notice", async () => {
    const { Notice } = await import("../helpers/obsidian");
    const p = await mount(makeVault(), { root: "Guide" });
    click(row(p, "Draft idea"));
    click(row(p, "Ghost"));
    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("links to a page that doesn't exist");
    expect(p.app.workspace.opened).toEqual([]);
  });

  it("shows the Unsorted group, and clicking a page in it opens that page", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    const group = q(p.el, ".bookspaces-unsorted")!;
    expect(q(group, ".bookspaces-part-title")!.textContent).toBe("Unsorted (1)");
    click(row(p, "Extra page"));
    await settle();
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Extra.md"]);
  });

  it("hides the Unsorted group with bookspaceUnsorted: hide", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceUnsorted: hide" }), { root: "Guide" });
    expect(q(p.el, ".bookspaces-unsorted")).toBeNull();
  });

  it("clicking a linked entry opens its page", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    click(row(p, "Later"));
    await settle();
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/later.md"]);
  });

  it("highlights the active page, and follows file-open", async () => {
    const app = makeVault();
    app.workspace.open(file(app, "Guide/setup.md"));
    const p = await mount(app, { root: "Guide" });
    const active = () => rows(p).filter((r) => r.classList.contains("is-active")).map((r) => q(r, ".bookspaces-entry-title")!.textContent);
    expect(active()).toEqual(["Setup guide"]);
    app.workspace.open(file(app, "Guide/Basics.md"));
    await settle();
    expect(active()).toEqual(["Basics Live"]);
  });

  it("opening a page of another book switches to that book", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    app.workspace.open(file(app, "Notes/Beta note.md"));
    await settle();
    expect(title(p)).toBe("Notes");
  });

  it("shows no chevrons, a flat list and hides tree actions when not collapsible", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceNumbered: true" }), { root: "Guide" });
    expect(bodyEl(p).classList.contains("bookspaces-flat")).toBe(true);
    expect(bodyEl(p).querySelector("[data-icon^='chevron']")).toBeNull();
    expect(row(p, "Part One").classList.contains("is-static")).toBe(true);
  });
});

describe("live page titles", () => {
  it("a bare wikilink shows the page's title; markdown links and aliases keep their text", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect(rowTexts(p)).toEqual(expect.arrayContaining(["Welcome", "Setup guide", "Hello alias"]));
  });

  it("updates after a metadata 'changed' event, keeping the filter input element and its text", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    const input = filterInput(p);
    typeInto(input, "e");
    input.focus();
    const intro = file(app, "Guide/Intro.md");
    await app.vault.modify(intro, "# Renamed Intro\n\nBody");
    await app.vault.modify(file(app, "Guide/setup.md"), "# Different\n\ntext");
    app.metadataCache.trigger("changed", intro);
    await settle();
    expect(rowTexts(p)).toContain("Renamed Intro");
    expect(rowTexts(p)).not.toContain("Welcome");
    expect(rowTexts(p)).toContain("Setup guide"); // markdown link text unchanged
    expect(rowTexts(p)).toContain("Hello alias"); // alias text unchanged
    expect(filterInput(p)).toBe(input);
    expect(input.value).toBe("e");
    expect(document.activeElement).toBe(input);
  });

  it("does not redraw when a page changes but its title does not", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    const intro = file(app, "Guide/Intro.md");
    app.metadataCache.trigger("changed", intro); // first sighting records the title
    await settle();
    const list = q(p.el, ".bookspaces-list");
    await app.vault.modify(intro, "# Welcome\n\nA lot more body");
    app.metadataCache.trigger("changed", intro);
    await settle();
    expect(q(p.el, ".bookspaces-list")).toBe(list);
  });

  it("a page in the Unsorted group follows its title too", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    const extra = file(app, "Guide/Extra.md");
    await app.vault.modify(extra, "# Extra renamed\n\nx");
    app.metadataCache.trigger("changed", extra);
    await settle();
    expect(row(p, "Extra renamed")).toBeTruthy();
  });

  it("the nav redraws when BOOKSPACE.md changes", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    await app.vault.process(file(app, "Guide/BOOKSPACE.md"), (t) => t + "\n- Brand new stub\n");
    await settle();
    expect(rowTexts(p)).toContain("Brand new stub");
    expect(isHidden(q(p.el, ".bookspaces-options-btn"))).toBe(false);
  });
});
