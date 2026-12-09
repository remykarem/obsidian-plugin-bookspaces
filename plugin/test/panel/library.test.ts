// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { clickAndSettle, key, type as typeInto } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import {
  bodyEl, bookTitles, closePanel, filterInput, isHidden, libraryRows, mount, q, resetWorld, rowTexts, settle, title, type Panel,
} from "../helpers/panel";
import { navSettingsFor } from "../../src/core/navSettings";
import { LS_LEVEL } from "../../src/vault/deviceState";

beforeEach(resetWorld);

const back = (p: Panel) => q(p.el, ".bookspaces-back")!;
const headers = (p: Panel) => Array.from(bodyEl(p).querySelectorAll(".bookspaces-library-header")).map((h) => h.textContent);

describe("empty and indexing states", () => {
  it("shows the empty state when the vault has no BOOKSPACE.md", async () => {
    const p = await mount(makeVault({ empty: true }));
    expect(q(p.el, ".bookspaces-empty")?.textContent).toContain("No BOOKSPACE.md found in this vault.");
    expect(title(p)).toBe("Bookspaces");
    expect(isHidden(back(p))).toBe(true);
    expect(isHidden(q(p.el, ".bookspaces-options-btn"))).toBe(true);
  });

  it("typing in the filter keeps the empty state when there are no books", async () => {
    const p = await mount(makeVault({ empty: true }), { level: "library" });
    typeInto(filterInput(p), "x");
    await settle();
    expect(q(p.el, ".bookspaces-empty")?.textContent).toContain("No BOOKSPACE.md found in this vault.");
    expect(title(p)).toBe("Bookspaces");
  });

  it("shows Indexing… until the cache is resolved, then draws the book", async () => {
    const app = makeVault();
    app.workspace.layoutReady = false;
    const p = await mount(app, { root: "Guide" });
    expect(bodyEl(p).textContent).toBe("Indexing…");
    app.metadataCache.trigger("resolved");
    await settle();
    expect(bodyEl(p).textContent).not.toContain("Indexing");
    expect(title(p)).toBe("Guide");
  });

  it("gives up waiting for the index after 3 seconds", async () => {
    const app = makeVault();
    app.workspace.layoutReady = false;
    const p = await mount(app, { root: "Guide" });
    await settle(3200);
    expect(bodyEl(p).textContent).not.toContain("Indexing");
  });
});

describe("Library level", () => {
  it("lists books grouped under parent-folder headers, alphabetical, ungrouped first", async () => {
    const p = await mount(makeVault(), { level: "library" });
    expect(title(p)).toBe("Bookspaces");
    expect(bookTitles(p)).toEqual(["Guide", "Notes", "Math"]);
    expect(headers(p)).toEqual(["Courses"]);
    const kids = Array.from(q(p.el, ".bookspaces-library")!.children).map((c) => c.textContent);
    expect(kids.indexOf("Courses")).toBeGreaterThan(kids.indexOf("Notes"));
  });

  it("shows no page counts by default, and the placeholder for the Library filter", async () => {
    const p = await mount(makeVault(), { level: "library" });
    expect(libraryRows(p).map((r) => q(r, ".bookspaces-book-hint"))).toEqual([null, null, null]);
    expect(filterInput(p).placeholder).toBe("Filter books…");
    expect(isHidden(back(p))).toBe(true);
  });

  it("shows 'N pages' under each book when the navigation setting is on, and redraws when it changes", async () => {
    const p = await mount(makeVault(), { level: "library" });
    navSettingsFor(p.app).set({ pageCounts: true });
    await settle();
    expect(libraryRows(p).map((r) => q(r, ".bookspaces-book-hint")!.textContent)).toEqual(["9 pages", "2 pages", "1 page"]);
    navSettingsFor(p.app).set({ pageCounts: false });
    await settle();
    expect(libraryRows(p).map((r) => q(r, ".bookspaces-book-hint"))).toEqual([null, null, null]);
  });

  it("pins the last-opened book", async () => {
    const p = await mount(makeVault(), { level: "library", root: "Notes" });
    const pinned = libraryRows(p).filter((r) => r.classList.contains("is-last"));
    expect(pinned.map((r) => q(r, ".bookspaces-book-title")!.textContent)).toEqual(["Notes"]);
    expect(q(pinned[0], ".bookspaces-book-pin")?.getAttribute("data-icon")).toBe("pin");
  });

  it("filter narrows the list and hides empty headers", async () => {
    const p = await mount(makeVault(), { level: "library" });
    const input = filterInput(p);
    typeInto(input, "math");
    expect(filterInput(p)).toBe(input); // the same element, so focus is never lost
    expect(bookTitles(p)).toEqual(["Math"]);
    expect(headers(p)).toEqual(["Courses"]);
    typeInto(filterInput(p), "guide");
    expect(bookTitles(p)).toEqual(["Guide"]);
    expect(headers(p)).toEqual([]);
    typeInto(filterInput(p), "zzz");
    expect(bodyEl(p).textContent).toContain("No matching books.");
  });

  it("tapping a row opens the book, with the Library back control", async () => {
    const p = await mount(makeVault(), { level: "library" });
    await clickAndSettle(libraryRows(p)[1]);
    expect(title(p)).toBe("Notes");
    expect(isHidden(back(p))).toBe(false);
    expect(back(p).textContent).toBe("Bookspaces");
    expect(rowTexts(p)).toEqual(["Alpha note", "Beta note"]);
    expect(p.app.device.get(LS_LEVEL)).toBe("book");
  });

  it("Enter on a focused row opens it too", async () => {
    const p = await mount(makeVault(), { level: "library" });
    key(libraryRows(p)[0], "Enter");
    await settle();
    expect(title(p)).toBe("Guide");
  });

  it("back returns to the Library and remembers the level", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    await clickAndSettle(back(p));
    expect(title(p)).toBe("Bookspaces");
    expect(p.app.device.get(LS_LEVEL)).toBe("library");
  });

  it("is still shown when there is only one book", async () => {
    const p = await mount(makeVault({ onlyGuide: true }), { level: "library" });
    expect(bookTitles(p)).toEqual(["Guide"]);
  });

  it("restores the last book and level on reopen", async () => {
    const app = makeVault();
    const first = await mount(app, { level: "library" });
    await clickAndSettle(libraryRows(first)[1]);
    await closePanel(first);
    const again = await mount(app);
    expect(title(again)).toBe("Notes");
    await clickAndSettle(back(again));
    await closePanel(again);
    expect(title(await mount(app))).toBe("Bookspaces");
  });

  it("the filter text is dropped when changing level", async () => {
    const p = await mount(makeVault(), { root: "Notes" });
    typeInto(filterInput(p), "alpha");
    expect(rowTexts(p)).toEqual(["Alpha note"]);
    await clickAndSettle(back(p));
    expect(filterInput(p).value).toBe("");
    expect(bookTitles(p)).toEqual(["Guide", "Notes", "Math"]);
  });
});
