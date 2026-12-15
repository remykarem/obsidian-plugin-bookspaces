// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { attachContext, longPressBusy } from "../../../src/panel/gestures/contextGesture";
import { attachSwipe, createSwipe, isInHorizontalScroller, type SwipeDirection } from "../../../src/panel/gestures/swipeGesture";

const touch = (...pts: [number, number][]) => ({ touches: pts.map(([x, y]) => ({ clientX: x, clientY: y })) });
const end = () => ({ touches: [] });

describe("createSwipe", () => {
  let clock: number;
  let swipes: SwipeDirection[];
  let lastScroll: number;
  let busy: boolean;
  let g: ReturnType<typeof createSwipe>;

  beforeEach(() => {
    clock = 1000;
    swipes = [];
    lastScroll = 0;
    busy = false;
    g = createSwipe((d) => swipes.push(d), { lastScroll: () => lastScroll, busy: () => busy, now: () => clock });
  });

  /** Drag one finger from (x0,y0) to (x1,y1) over `ms`, in two moves. */
  const drag = (x0: number, y0: number, x1: number, y1: number, ms = 200) => {
    g.touchStart(touch([x0, y0]));
    clock += ms / 2;
    g.touchMove(touch([(x0 + x1) / 2, (y0 + y1) / 2]));
    clock += ms / 2;
    g.touchMove(touch([x1, y1]));
    g.touchEnd(end());
  };

  it("a quick leftward drag fires left", () => {
    drag(200, 100, 120, 104);
    expect(swipes).toEqual(["left"]);
  });

  it("a rightward drag fires right (the caller ignores it)", () => {
    drag(100, 100, 180, 100);
    expect(swipes).toEqual(["right"]);
  });

  it("a vertical scroll does not fire", () => {
    drag(100, 100, 100, 20);
    drag(100, 100, 104, 220);
    expect(swipes).toEqual([]);
  });

  it("a slow drag does not fire", () => {
    drag(200, 100, 100, 100, 900);
    expect(swipes).toEqual([]);
  });

  it("a short move does not fire", () => {
    drag(200, 100, 150, 100);
    expect(swipes).toEqual([]);
  });

  it("a diagonal drag does not fire", () => {
    drag(200, 100, 120, 150);
    expect(swipes).toEqual([]);
  });

  it("exactly 60 px of horizontal travel is enough", () => {
    drag(200, 100, 140, 100);
    expect(swipes).toEqual(["left"]);
  });

  it("multi-touch does not fire", () => {
    g.touchStart(touch([200, 100], [210, 100]));
    g.touchMove(touch([100, 100], [110, 100]));
    g.touchEnd(end());
    g.touchStart(touch([200, 100]));
    g.touchMove(touch([150, 100], [160, 100])); // second finger lands mid-swipe
    g.touchMove(touch([100, 100]));
    g.touchEnd(end());
    expect(swipes).toEqual([]);
  });

  it("a finger that scrolled first and then went sideways does not fire", () => {
    g.touchStart(touch([200, 100]));
    g.touchMove(touch([200, 130]));
    g.touchMove(touch([100, 130]));
    g.touchEnd(end());
    expect(swipes).toEqual([]);
  });

  it("a touch during which the list scrolled does not fire", () => {
    g.touchStart(touch([200, 100]));
    lastScroll = clock;
    g.touchMove(touch([100, 100]));
    g.touchEnd(end());
    expect(swipes).toEqual([]);
  });

  it("does not fire while a long-press is busy", () => {
    busy = true;
    drag(200, 100, 100, 100);
    expect(swipes).toEqual([]);
  });

  it("a finger that rests before moving does not fire", () => {
    g.touchStart(touch([200, 100]));
    clock += 400;
    g.touchMove(touch([100, 100]));
    g.touchEnd(end());
    expect(swipes).toEqual([]);
  });

  it("touchcancel abandons the gesture", () => {
    g.touchStart(touch([200, 100]));
    g.touchMove(touch([100, 100]));
    g.cancel();
    g.touchEnd(end());
    expect(swipes).toEqual([]);
  });
});

describe("swipe with the long-press", () => {
  type Listener = (ev: any) => void;
  class FakeEl {
    isConnected = true;
    classes = new Set<string>();
    listeners: Record<string, Listener[]> = {};
    addClass(...c: string[]) { c.forEach((x) => this.classes.add(x)); }
    removeClass(...c: string[]) { c.forEach((x) => this.classes.delete(x)); }
    addEventListener(type: string, fn: Listener) { (this.listeners[type] ??= []).push(fn); }
    emit(type: string, ev: any) { (this.listeners[type] ?? []).forEach((f) => f(ev)); return ev; }
  }

  it("a horizontal move cancels the long-press, and a held-then-flicked finger is not a swipe", () => {
    let clock = 1000;
    let timers: { fn: () => void; at: number; id: number }[] = [];
    const advance = (ms: number) => {
      clock += ms;
      for (const t of timers.filter((t) => t.at <= clock)) t.fn();
      timers = timers.filter((t) => t.at > clock);
    };
    const el = new FakeEl();
    const opened: unknown[] = [];
    const swipes: SwipeDirection[] = [];
    let id = 0;
    attachContext(el, (p) => opened.push(p), {
      lastScroll: () => 0,
      now: () => clock,
      setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: ++id }), id),
      clearTimer: (i) => void (timers = timers.filter((t) => t.id !== i)),
    });
    attachSwipe(el, (d) => swipes.push(d), { lastScroll: () => 0, busy: longPressBusy, now: () => clock });

    // Hold until the press arms, then flick left: the press is cancelled and no menu opens.
    el.emit("touchstart", touch([200, 100]));
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(true);
    expect(longPressBusy(clock)).toBe(true);
    el.emit("touchmove", touch([100, 100]));
    expect(el.classes.has("is-pressing")).toBe(false);
    el.emit("touchend", { touches: [], preventDefault() {} });
    expect(opened).toEqual([]);
    // Within 600 ms of the start, but the finger was held first: a long-press, not a swipe.
    expect(swipes).toEqual([]);

    // A real swipe afterwards still works.
    advance(2000);
    el.emit("touchstart", touch([200, 100]));
    advance(100);
    el.emit("touchmove", touch([100, 100]));
    el.emit("touchend", { touches: [], preventDefault() {} });
    expect(swipes).toEqual(["left"]);
    expect(opened).toEqual([]);
  });
});

describe("swipe ignore (toolbar and horizontal scrollers)", () => {
  type Ls = (ev: any) => void;
  const setup = () => {
    document.body.innerHTML = `<div id="panel"><div class="bookspaces-header"><span id="h"></span></div>
      <div class="bookspaces-entry-toolbar"><button id="b"></button></div>
      <div style="overflow-x:auto"><i id="sc"></i></div>
      <div class="bookspaces-body"><div id="row"></div></div></div>`;
    const panel = document.getElementById("panel")!;
    const swipes: SwipeDirection[] = [];
    const ls: Record<string, Ls[]> = {};
    const el = { addEventListener: (t: string, f: Ls) => (ls[t] ??= []).push(f) };
    attachSwipe(el as never, (d) => swipes.push(d), {
      lastScroll: () => 0,
      ignore: (t) => isInHorizontalScroller(t, panel),
    });
    const fire = (type: string, ev: any) => ls[type].forEach((f) => f(ev));
    const swipeFrom = (id: string) => {
      const target = document.getElementById(id);
      fire("touchstart", { target, ...touch([200, 100]) });
      fire("touchmove", { target, ...touch([150, 100]) });
      fire("touchmove", { target, ...touch([100, 100]) });
      fire("touchend", { target, touches: [] });
    };
    return { swipes, swipeFrom, panel };
  };

  it("a swipe that starts in the toolbar does nothing", () => {
    const { swipes, swipeFrom } = setup();
    swipeFrom("b");
    expect(swipes).toEqual([]);
  });

  it("a swipe that starts in another horizontally scrollable element does nothing", () => {
    const { swipes, swipeFrom } = setup();
    swipeFrom("sc");
    expect(swipes).toEqual([]);
  });

  it("a swipe that starts in the list or the header still goes back", () => {
    const { swipes, swipeFrom } = setup();
    swipeFrom("row");
    swipeFrom("h");
    expect(swipes).toEqual(["left", "left"]);
  });

  it("a toolbar swipe does not poison the next one", () => {
    const { swipes, swipeFrom } = setup();
    swipeFrom("b");
    swipeFrom("row");
    expect(swipes).toEqual(["left"]);
  });

  it("isInHorizontalScroller is false for null and for the boundary itself", () => {
    const { panel } = setup();
    expect(isInHorizontalScroller(null, panel)).toBe(false);
    expect(isInHorizontalScroller(panel, panel)).toBe(false);
  });
});
