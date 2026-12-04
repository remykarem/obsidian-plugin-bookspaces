// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { click, rightClick, touch } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Menu, setPlatform } from "../helpers/obsidian";
import { bodyEl, mount, resetWorld, row, separators, settle, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const more = (el: Element) => el.querySelector<HTMLElement>(".bookspaces-more");
const open = async (kind: "desktop" | "phone"): Promise<Panel> => {
  setPlatform(kind);
  return mount(makeVault(), { root: "Guide" });
};

describe("per-row more button (phone)", () => {
  it("is on Unsorted rows only: not on Parts, separators, pages or stubs", async () => {
    const p = await open("phone");
    expect(more(row(p, "Extra page"))).not.toBeNull();
    expect(more(row(p, "Part One"))).toBeNull();
    expect(more(separators(p)[0])).toBeNull();
    for (const t of ["Setup guide", "Draft idea", "Ghost", "Later"]) expect(more(row(p, t))).toBeNull();
    expect(more(bodyEl(p).querySelector(".bookspaces-unsorted > .bookspaces-part")!)).toBeNull(); // the heading has no menu
  });

  it("is absent on desktop", async () => {
    const p = await open("desktop");
    expect(bodyEl(p).querySelector(".bookspaces-more")).toBeNull();
  });

  it("opens each row's own right-click menu (the one desktop opens)", async () => {
    const rows = (p: Panel) => [row(p, "Extra page")];
    const phone = await open("phone");
    const fromButton: string[][] = [];
    for (const el of rows(phone)) {
      Menu.reset();
      click(more(el)!);
      await settle();
      fromButton.push(Menu.last!.titles);
    }
    resetWorld();
    const desktop = await open("desktop");
    const fromRightClick: string[][] = [];
    for (const el of rows(desktop)) {
      Menu.reset();
      rightClick(el);
      await settle();
      fromRightClick.push(Menu.last!.titles);
    }
    expect(fromButton).toEqual(fromRightClick);
    expect(fromButton[0].length).toBeGreaterThan(0);
  });

  it("does not run the row's click (an Unsorted row does not open)", async () => {
    const p = await open("phone");
    click(more(row(p, "Extra page"))!);
    await settle();
    expect(p.app.workspace.opened).toHaveLength(0);
  });

  it("a touch on it never arms a hold or a drag on the row", async () => {
    const p = await open("phone");
    const unsorted = row(p, "Extra page");
    touch(more(unsorted)!, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    expect(unsorted.classList.contains("is-pressing")).toBe(false);
    touch(more(unsorted)!, "touchmove", 50, 90);
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
    expect(more(unsorted)!.getAttribute("draggable")).toBeNull();
  });
});

describe("hold on a phone", () => {
  it("then move still drags (no menu involved)", async () => {
    const p = await open("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    const m = touch(from, "touchmove", 50, 90);
    expect(m.defaultPrevented).toBe(true);
    expect(document.querySelector(".bookspaces-drag-ghost")).not.toBeNull();
    touch(from, "touchend");
    await settle();
    expect(Menu.shown).toHaveLength(0);
  });
});

describe("desktop right-click", () => {
  it("still opens the menus", async () => {
    const p = await open("desktop");
    rightClick(row(p, "Setup guide"));
    await settle();
    expect(Menu.last!.titles).toContain("Move up");
    Menu.reset();
    rightClick(bodyEl(p));
    expect(Menu.last!.titles).toContain("Add stub at end…");
  });
});

describe("styles.css", () => {
  const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
  it("has a rule for the new classes", () => {
    expect(css).toMatch(/\.bookspaces-more\s*\{/);
    expect(css).toMatch(/\.is-pressing[^{]*\{[^}]*touch-action: none/);
  });
});
