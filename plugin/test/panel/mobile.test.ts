// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { click, swipe, touch } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { Menu, setPlatform } from "../helpers/obsidian";
import { closePanel, bodyEl, lastMenu, mount, resetWorld, row, settle, title } from "../helpers/panel";

beforeEach(() => {
  resetWorld();
  setPlatform("phone");
});

const openGuide = () => mount(makeVault(), { root: "Guide" });

describe("back swipe", () => {
  it("a horizontal swipe in a book returns to the Library (either direction)", async () => {
    for (const [from, to] of [[[200, 100], [60, 105]], [[60, 100], [200, 95]]] as [number, number][][]) {
      const p = await openGuide();
      swipe(bodyEl(p), from as [number, number], to as [number, number]);
      await settle();
      expect(title(p)).toBe("Bookspaces");
      await closePanel(p);
    }
  });

  it("works from the header and from a row (the touch bubbles to the panel)", async () => {
    const p = await openGuide();
    swipe(row(p, "Later"), [200, 100], [60, 100]);
    await settle();
    expect(title(p)).toBe("Bookspaces");
  });

  it("a vertical scroll does not go back", async () => {
    const p = await openGuide();
    swipe(bodyEl(p), [100, 300], [105, 100], 200);
    await settle();
    expect(title(p)).toBe("Guide");
  });

  it("a short or slow horizontal drag does not go back", async () => {
    const p = await openGuide();
    swipe(bodyEl(p), [100, 100], [130, 100]);
    swipe(bodyEl(p), [200, 100], [60, 100], 900);
    await settle();
    expect(title(p)).toBe("Guide");
  });

  it("a swipe in the Library does nothing", async () => {
    const p = await mount(makeVault(), { level: "library" });
    swipe(bodyEl(p), [200, 100], [60, 100]);
    await settle();
    expect(title(p)).toBe("Bookspaces");
  });

  it("a swipe right after the list scrolled is ignored", async () => {
    const p = await openGuide();
    bodyEl(p).dispatchEvent(new Event("scroll"));
    swipe(bodyEl(p), [200, 100], [60, 100]);
    expect(title(p)).toBe("Guide");
  });

  it("is not wired on desktop", async () => {
    setPlatform("desktop");
    const p = await openGuide();
    swipe(bodyEl(p), [200, 100], [60, 100]);
    await settle();
    expect(title(p)).toBe("Guide");
  });
});

describe("long press", () => {
  it("arms after 500 ms (row highlights); lifting opens no menu and swallows the click", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    touch(r, "touchstart", 50, 50);
    expect(r.classList.contains("is-pressing")).toBe(false);
    vi.advanceTimersByTime(500);
    expect(r.classList.contains("is-pressing")).toBe(true);
    const end = touch(r, "touchend");
    expect(end.defaultPrevented).toBe(true); // swallows the click that would follow
    await settle();
    expect(r.classList.contains("is-pressing")).toBe(false);
    expect(Menu.shown).toHaveLength(0); // a hold never opens a menu on a phone
  });

  it("a native contextmenu event (Android long-press) opens nothing but is swallowed", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    touch(r, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    const ev = new Event("contextmenu", { bubbles: true, cancelable: true });
    r.dispatchEvent(ev);
    touch(r, "touchend");
    await settle();
    expect(ev.defaultPrevented).toBe(true);
    expect(Menu.shown).toHaveLength(0);
  });

  it("a quick tap does not open a menu", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    touch(r, "touchstart", 50, 50);
    vi.advanceTimersByTime(200);
    touch(r, "touchend");
    await settle();
    expect(Menu.shown).toHaveLength(0);
  });

  it("moving the finger more than 10 px cancels it", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    touch(r, "touchstart", 50, 50);
    touch(r, "touchmove", 50, 70);
    vi.advanceTimersByTime(600);
    touch(r, "touchend");
    await settle();
    expect(Menu.shown).toHaveLength(0);
  });

  it("starting during a scroll is ignored", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    bodyEl(p).dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(100);
    touch(r, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(r, "touchend");
    await settle();
    expect(Menu.shown).toHaveLength(0);
  });

  it("on empty space it opens nothing (those actions are in the toolbar)", async () => {
    const p = await openGuide();
    touch(bodyEl(p), "touchstart", 5, 5);
    vi.advanceTimersByTime(500);
    touch(bodyEl(p), "touchend");
    bodyEl(p).dispatchEvent(new Event("contextmenu", { bubbles: true, cancelable: true }));
    expect(Menu.shown).toHaveLength(0);
  });

  it("a long-press is not taken for a swipe", async () => {
    const p = await openGuide();
    const r = row(p, "Setup guide");
    touch(r, "touchstart", 200, 50);
    vi.advanceTimersByTime(500);
    touch(r, "touchmove", 100, 50);
    touch(r, "touchmove", 60, 50);
    touch(r, "touchend");
    await settle();
    expect(title(p)).toBe("Guide");
  });
});

describe("phone specifics", () => {
  it("opening a page closes the drawer", async () => {
    const p = await openGuide();
    click(row(p, "Later"));
    await settle();
    expect(p.app.workspace.leftSplit.collapsed).toBe(1);
  });

  it("drag and drop is off", async () => {
    const p = await openGuide();
    expect(row(p, "Later").draggable).not.toBe(true);
  });
});
