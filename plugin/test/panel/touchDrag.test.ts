// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { drag, sized, touch, type as typeInto } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { setPlatform } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, resetWorld, row, rowTexts, separators, settle, title, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const lines = (p: Panel) => p.app.vault.content(GUIDE)!.split("\n");
const Y = { before: 102, after: 138, child: 120 }; // inside a target sized top=100, height=40
type Zone = keyof typeof Y;
type Pick = (p: Panel) => HTMLElement;

/** What the finger is over: the one place elementFromPoint looks. */
const pointAt = (el: Element | null) => ((document as any).elementFromPoint = () => el);

async function openAs(kind: "desktop" | "phone"): Promise<Panel> {
  setPlatform(kind);
  return mount(makeVault(), { root: "Guide" });
}

/** Hold `from` for 500 ms, move the finger onto `to` (zone), lift. */
async function touchDrop(from: HTMLElement, to: HTMLElement | null, zone: Zone = "child") {
  if (to) sized(to, 100, 40);
  touch(from, "touchstart", 50, 50);
  vi.advanceTimersByTime(500);
  touch(from, "touchmove", 50, 80); // past the 10 px tolerance: the drag starts
  pointAt(to);
  touch(from, "touchmove", 50, to ? Y[zone] : 400);
  const up = touch(from, "touchend");
  await settle();
  return up;
}

async function desktopDrop(from: HTMLElement, to: HTMLElement, zone: Zone) {
  sized(to, 100, 40);
  drag(from, "dragstart");
  drag(to, "dragover", Y[zone]);
  drag(to, "drop", Y[zone]);
  await settle();
}

const rowsOf = (...titles: string[]): Pick => (p) => row(p, titles[0]);
const CASES: { name: string; from: Pick; to: Pick; zone: Zone }[] = [
  { name: "a page before another", from: rowsOf("Later"), to: rowsOf("Welcome"), zone: "before" },
  { name: "a stub nested as first child", from: rowsOf("Draft idea"), to: rowsOf("Welcome"), zone: "child" },
  { name: "a page after another", from: rowsOf("Welcome"), to: rowsOf("Later"), zone: "after" },
  { name: "a page with children (whole subtree) onto a part", from: rowsOf("Basics Live"), to: rowsOf("Part Two"), zone: "child" },
  { name: "a part before another part", from: rowsOf("Part Two"), to: rowsOf("Part One"), zone: "child" },
  { name: "a separator onto a top-level page", from: (p) => separators(p)[0], to: rowsOf("Setup guide"), zone: "after" },
  { name: "an Unsorted page after a page", from: rowsOf("Extra page"), to: rowsOf("Later"), zone: "after" },
];

describe("touch drag: the same edits as the desktop drag", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const desk = await openAs("desktop");
      await desktopDrop(c.from(desk), c.to(desk), c.zone);
      const expected = lines(desk);
      expect(expected).not.toEqual(lines(await openAs("desktop"))); // the drop did something

      resetWorld();
      const phone = await openAs("phone");
      const up = await touchDrop(c.from(phone), c.to(phone), c.zone);
      expect(lines(phone)).toEqual(expected);
      expect(up.defaultPrevented).toBe(true); // no click, no menu
      expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
    });
  }
});

describe("touch drag: on screen", () => {
  it("shows a ghost with the row's text while dragging, and removes it after", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 60, 90);
    const ghost = document.querySelector<HTMLElement>(".bookspaces-drag-ghost")!;
    expect(ghost.textContent).toBe("Later");
    expect(ghost.style.transform).toContain("74px"); // 60 + offset
    expect(from.classList.contains("is-dragging")).toBe(true);
    touch(from, "touchend");
    await settle();
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
    expect(from.classList.contains("is-dragging")).toBe(false);
  });

  it("highlights the row under the finger with the desktop drop classes", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later"), to = row(p, "Welcome");
    sized(to, 100, 40);
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 80);
    pointAt(to);
    touch(from, "touchmove", 50, Y.before);
    expect(to.classList.contains("is-drop-before")).toBe(true);
    touch(from, "touchmove", 50, Y.after);
    expect(to.classList.contains("is-drop-after")).toBe(true);
    expect(to.classList.contains("is-drop-before")).toBe(false);
    touch(from, "touchend");
    await settle();
  });

  it("holding without moving opens no menu and drags nothing", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchend");
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
    expect(from.classList.contains("is-dragging")).toBe(false);
  });

  it("moving before the hold completes leaves the scroll alone", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    const m = touch(from, "touchmove", 50, 120);
    vi.advanceTimersByTime(600);
    expect(m.defaultPrevented).toBe(false);
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
  });

  it("the drag does not trigger the back swipe", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 200, 100);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 100, 100);
    pointAt(null);
    touch(from, "touchmove", 60, 100);
    touch(from, "touchend");
    await settle();
    expect(title(p)).toBe("Guide");
  });

  it("auto-scrolls the list near its bottom edge", async () => {
    const p = await openAs("phone");
    const body = bodyEl(p);
    body.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600, left: 0, right: 0, width: 0, x: 0, y: 0 }) as DOMRect;
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 300);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 330);
    pointAt(null);
    touch(from, "touchmove", 50, 590);
    const top = body.scrollTop;
    vi.advanceTimersByTime(100);
    expect(body.scrollTop).toBeGreaterThan(top);
    touch(from, "touchend");
    const stopped = body.scrollTop;
    vi.advanceTimersByTime(200);
    expect(body.scrollTop).toBe(stopped);
  });

  it("dropping on empty space of the list moves the page to the end of the book", async () => {
    const p = await openAs("phone");
    const from = row(p, "Welcome");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 80);
    pointAt(bodyEl(p));
    touch(from, "touchmove", 50, 500);
    expect(bodyEl(p).classList.contains("is-drop-end")).toBe(true);
    touch(from, "touchend");
    await settle();
    const l = lines(p).filter((x) => x.trim());
    expect(l[l.length - 1]).toBe("- [[Intro]]");
  });
});

describe("touch drag: refusals", () => {
  it("dropping a page onto its own child changes nothing", async () => {
    const p = await openAs("phone");
    const before = lines(p);
    await touchDrop(row(p, "Basics Live"), row(p, "Advanced"));
    expect(lines(p)).toEqual(before);
    expect(rowTexts(p)).toContain("Advanced");
  });

  it("a separator onto a nested page changes nothing", async () => {
    const p = await openAs("phone");
    const before = lines(p);
    await touchDrop(separators(p)[0], row(p, "Advanced"));
    expect(lines(p)).toEqual(before);
  });

  it("releasing over nothing drops nothing", async () => {
    const p = await openAs("phone");
    const before = lines(p);
    await touchDrop(row(p, "Later"), null);
    expect(lines(p)).toEqual(before);
  });

  it("no drag while the list is filtered: the hold does nothing", async () => {
    const p = await openAs("phone");
    typeInto(filterInput(p), "later");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 90);
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
  });

  it("no drag in a book newer than the plugin supports", async () => {
    setPlatform("phone");
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 90);
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
  });

  it("a redraw mid-drag cancels the drag cleanly", async () => {
    const p = await openAs("phone");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 90);
    typeInto(filterInput(p), "x"); // redraws the rows
    await settle();
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
    touch(from, "touchend");
  });
});

describe("desktop is unchanged", () => {
  it("rows are HTML5-draggable on desktop and not on a phone (no iOS drag session)", async () => {
    const desk = await openAs("desktop");
    expect(row(desk, "Later").draggable).toBe(true);
    resetWorld();
    const phone = await openAs("phone");
    expect(row(phone, "Later").draggable).not.toBe(true);
  });

  it("a hold-and-move on desktop does not start a touch drag", async () => {
    const p = await openAs("desktop");
    const from = row(p, "Later");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 90);
    expect(document.querySelector(".bookspaces-drag-ghost")).toBeNull();
  });
});
