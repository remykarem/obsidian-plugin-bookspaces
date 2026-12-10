// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const confirm = vi.hoisted(() => ({ answer: true, calls: [] as unknown[][] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  confirmDialog: vi.fn(async (...a: unknown[]) => {
    confirm.calls.push(a);
    return confirm.answer;
  }),
}));

import type { TFile } from "obsidian";
import { click, rightClick, type as typeInto } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { filterInput, lastMenu, mount, q, resetWorld, row, settle, type Panel } from "../helpers/panel";
import { registerProgressEvents } from "../../src/progress/progressEvents";
import { progressFor } from "../../src/progress/progressStore";

beforeEach(() => {
  resetWorld();
  confirm.answer = true;
  confirm.calls = [];
});

// Guide's real pages: Intro (listed twice), setup, Basics, Advanced, later, After = 6.
const open = () => mount(makeVault(), { root: "Guide" });
const dot = (p: Panel, t: string) => q(row(p, t), ".bookspaces-dot");
const text = (p: Panel) => q(p.el, ".bookspaces-progress-text")?.textContent ?? null;
const clickRow = async (p: Panel, t: string) => (click(row(p, t)), await settle());
const menu = async (p: Panel, t: string) => (rightClick(row(p, t)), await settle(), lastMenu());
const gear = async (p: Panel) => (click(q(p.el, ".bookspaces-options-btn")!), await settle(), lastMenu());

describe("dots", () => {
  it("real pages get a grey unread dot; stubs, missing links and parts get none", async () => {
    const p = await open();
    const d = dot(p, "Welcome")!;
    expect(d.classList.contains("is-read")).toBe(false);
    expect(d.getAttribute("aria-label")).toBe("Unread");
    expect(d.getAttribute("title")).toBe("Unread");
    expect(dot(p, "Draft idea")).toBeNull();
    expect(dot(p, "Ghost")).toBeNull();
    expect(q(row(p, "Part One"), ".bookspaces-dot")).toBeNull();
  });

  it("the dot sits before the title and every entry keeps a slot so titles line up", async () => {
    const p = await open();
    const el = row(p, "Draft idea");
    const kids = [...el.children].map((c) => c.className.split(" ")[0]);
    expect(kids.indexOf("bookspaces-dot-slot")).toBeLessThan(kids.indexOf("bookspaces-entry-title"));
    expect(q(el, ".bookspaces-dot-slot")).not.toBeNull();
  });

  it("clicking a row marks the page read: green dot, label Read", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    const d = dot(p, "Welcome")!;
    expect(d.classList.contains("is-read")).toBe(true);
    expect(d.getAttribute("aria-label")).toBe("Read");
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Intro.md"]);
  });

  it("a page listed twice is read in both rows", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    expect(dot(p, "Hello alias")!.classList.contains("is-read")).toBe(true);
  });

  it("clicking a stub or missing link does not mark anything", async () => {
    const p = await open();
    await clickRow(p, "Draft idea");
    await clickRow(p, "Ghost");
    expect(progressFor(p.app).readPaths("Guide").size).toBe(0);
  });

  it("opening a page from elsewhere does not mark it", async () => {
    const p = await open();
    p.app.workspace.open(p.app.vault.getAbstractFileByPath("Guide/Intro.md") as TFile);
    await settle();
    expect(dot(p, "Welcome")!.classList.contains("is-read")).toBe(false);
    expect(text(p)).toBe("0%");
  });

  it("Unsorted pages have no dot and do not count", async () => {
    const p = await open();
    expect(q(row(p, "Extra page"), ".bookspaces-dot")).toBeNull();
    await clickRow(p, "Extra page");
    expect(progressFor(p.app).readPaths("Guide").size).toBe(0);
  });
});

describe("context menu", () => {
  it("toggles between Mark as read and Mark as unread", async () => {
    const p = await open();
    let m = await menu(p, "Setup guide");
    expect(m.titles).toContain("Mark as read");
    expect(m.titles).not.toContain("Mark as unread");
    m.click("Mark as read");
    await settle();
    expect(dot(p, "Setup guide")!.classList.contains("is-read")).toBe(true);
    expect(p.app.workspace.opened).toEqual([]); // marking does not open the page
    m = await menu(p, "Setup guide");
    expect(m.titles).toContain("Mark as unread");
    m.click("Mark as unread");
    await settle();
    expect(dot(p, "Setup guide")!.classList.contains("is-read")).toBe(false);
  });

  it("is not offered on stubs, missing links or parts", async () => {
    const p = await open();
    for (const t of ["Draft idea", "Ghost", "Part One"]) {
      const titles = (await menu(p, t)).titles;
      expect(titles.some((x) => /Mark as (un)?read/.test(x))).toBe(false);
    }
  });
});

describe("progress bar", () => {
  it("shows the percent of distinct real pages, floored", async () => {
    const p = await open();
    expect(text(p)).toBe("0%");
    await clickRow(p, "Welcome"); // 1 of 6
    expect(text(p)).toBe("16%");
    await clickRow(p, "Setup guide");
    expect(text(p)).toBe("33%");
    expect(q(p.el, ".bookspaces-progress-fill")!.style.width).toBe("33%");
    expect(q(p.el, ".bookspaces-progress")!.getAttribute("aria-valuenow")).toBe("33");
  });

  it("sits above the list and reaches 100% only when every page is read", async () => {
    const p = await open();
    const body = q(p.el, ".bookspaces-body")!;
    expect(body.querySelector(".bookspaces-progress")!.nextElementSibling!.classList.contains("bookspaces-list")).toBe(true);
    for (const t of ["Welcome", "Setup guide", "Basics Live", "Advanced", "Later"]) await clickRow(p, t);
    expect(text(p)).toBe("83%");
    await clickRow(p, "After");
    expect(text(p)).toBe("100%");
  });

  it("is hidden when the book has no real pages", async () => {
    const app = makeVault();
    app.vault.seed("Stubs/BOOKSPACE.md", "---\nbookspaceVersion: 1\n---\n\n- Only a stub\n- [Gone](./gone.md)\n");
    const p = await mount(app, { root: "Stubs" });
    expect(p.el.querySelector(".bookspaces-progress")).toBeNull();
  });

  it("is not shown on the Bookspaces list", async () => {
    const p = await mount(makeVault(), { level: "library" });
    expect(p.el.querySelector(".bookspaces-progress")).toBeNull();
  });

  it("ignores the filter text", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    typeInto(filterInput(p), "Advanced");
    await settle();
    expect(text(p)).toBe("16%");
    typeInto(filterInput(p), "zzz");
    await settle();
    expect(text(p)).toBe("16%");
  });

  it("follows pages being added or removed from the book", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    await p.app.vault.delete(p.app.vault.getAbstractFileByPath("Guide/later.md")!);
    await settle();
    expect(text(p)).toBe("20%"); // 1 of 5; "Later" is now a missing link
    expect(dot(p, "Later")).toBeNull();
  });
});

describe("reset from the gear menu", () => {
  it("is hidden while nothing is read", async () => {
    const p = await open();
    expect((await gear(p)).titles).not.toContain("Mark bookspace as unread");
  });

  it("asks first, and a no changes nothing", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    confirm.answer = false;
    (await gear(p)).click("Mark bookspace as unread");
    await settle();
    expect(confirm.calls).toHaveLength(1);
    expect(text(p)).toBe("16%");
  });

  it("a yes resets this book only", async () => {
    const p = await open();
    await clickRow(p, "Welcome");
    progressFor(p.app).markRead("Notes", "Notes/Alpha note.md");
    (await gear(p)).click("Mark bookspace as unread");
    await settle();
    expect(text(p)).toBe("0%");
    expect(dot(p, "Welcome")!.classList.contains("is-read")).toBe(false);
    expect(progressFor(p.app).isRead("Notes", "Notes/Alpha note.md")).toBe(true);
    expect((await gear(p)).titles).not.toContain("Mark bookspace as unread");
  });
});

describe("following the vault and data.json", () => {
  it("a renamed page stays read, and the bar is unchanged", async () => {
    const p = await open();
    registerProgressEvents(p.app as never, () => {});
    await clickRow(p, "Setup guide");
    await p.app.vault.rename(p.app.vault.getAbstractFileByPath("Guide/setup.md")!, "Guide/setup2.md");
    expect(progressFor(p.app).isRead("Guide", "Guide/setup2.md")).toBe(true);
    expect(progressFor(p.app).isRead("Guide", "Guide/setup.md")).toBe(false);
  });

  it("renaming or deleting the book's folder re-keys or drops its progress", async () => {
    const p = await open();
    registerProgressEvents(p.app as never, () => {});
    await clickRow(p, "Setup guide");
    const folder = p.app.vault.getAbstractFileByPath("Guide")!;
    await p.app.vault.rename(folder, "Handbook");
    expect(progressFor(p.app).isRead("Handbook", "Handbook/setup.md")).toBe(true);
    await p.app.vault.delete(p.app.vault.getAbstractFileByPath("Handbook")!);
    expect(progressFor(p.app).readPaths("Handbook").size).toBe(0);
  });

  it("an external change to data.json re-renders the dots", async () => {
    const p = await open();
    progressFor(p.app).replaceFromData({ Guide: ["Guide/Intro.md", "Guide/After.md"] });
    expect(dot(p, "Welcome")!.classList.contains("is-read")).toBe(true);
    expect(text(p)).toBe("33%");
  });
});

describe("bookspaceProgress default", () => {
  const withKey = async (key: string) => {
    const app = makeVault();
    const f = app.vault.getAbstractFileByPath("Guide/BOOKSPACE.md") as TFile;
    await app.vault.modify(f, (await app.vault.read(f)).replace(/^bookspaceProgress:.*\n/m, key));
    return mount(app, { root: "Guide" });
  };

  it("a book with no bookspaceProgress key shows no dots, no bar and no Mark as read item", async () => {
    const p = await withKey("");
    expect(p.el.querySelector(".bookspaces-dot")).toBeNull();
    expect(p.el.querySelector(".bookspaces-progress")).toBeNull();
    const m = await menu(p, "Setup guide");
    expect(m.titles.some((x) => /Mark as (un)?read/.test(x))).toBe(false);
  });

  it("bookspaceProgress: true shows the dots, the bar and Mark as read", async () => {
    const p = await withKey("bookspaceProgress: true\n");
    expect(p.el.querySelector(".bookspaces-dot")).not.toBeNull();
    expect(p.el.querySelector(".bookspaces-progress")).not.toBeNull();
    expect((await menu(p, "Setup guide")).titles).toContain("Mark as read");
  });
});

describe("bookspaceProgress off", () => {
  const off = () => mount(makeVault({ guideFm: "bookspaceProgress: false" }), { root: "Guide" });

  it("no dots, no dot slot, no bar", async () => {
    const p = await off();
    expect(p.el.querySelector(".bookspaces-dot")).toBeNull();
    expect(p.el.querySelector(".bookspaces-dot-slot")).toBeNull();
    expect(p.el.querySelector(".bookspaces-progress")).toBeNull();
  });

  it("row menu has no Mark as read/unread but still has Open", async () => {
    const p = await off();
    const m = await menu(p, "Setup guide");
    expect(m.titles).toContain("Open");
    expect(m.titles.some((x) => /Mark as (un)?read/.test(x))).toBe(false);
  });

  it("gear menu has no 'Mark bookspace as unread', even with pages read", async () => {
    const p = await off();
    progressFor(p.app).markRead("Guide", "Guide/Intro.md");
    await settle();
    expect((await gear(p)).titles).not.toContain("Mark bookspace as unread");
  });

  it("clicking a page still records it silently; turning progress on shows the history", async () => {
    const p = await off();
    await clickRow(p, "Welcome");
    expect(progressFor(p.app).isRead("Guide", "Guide/Intro.md")).toBe(true);
    expect(p.el.querySelector(".bookspaces-dot")).toBeNull();
    const m = await gear(p);
    expect(m.find("Show reading progress").checked).toBe(false);
    m.click("Show reading progress");
    await settle();
    expect(p.app.vault.content("Guide/BOOKSPACE.md")).toContain("bookspaceProgress: true");
    expect(dot(p, "Welcome")!.classList.contains("is-read")).toBe(true);
    expect(text(p)).toBe("16%");
  });

  it("the gear toggle turns progress off", async () => {
    const p = await open();
    expect(dot(p, "Welcome")).not.toBeNull();
    (await gear(p)).click("Show reading progress");
    await settle();
    expect(p.app.vault.content("Guide/BOOKSPACE.md")).toContain("bookspaceProgress: false");
    expect(p.el.querySelector(".bookspaces-dot-slot")).toBeNull();
    expect(p.el.querySelector(".bookspaces-progress")).toBeNull();
  });
});
