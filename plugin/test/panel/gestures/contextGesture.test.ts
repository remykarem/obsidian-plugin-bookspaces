import { beforeEach, describe, expect, it } from "vitest";
import { attachContext, type GestureTarget, type Pos } from "../../../src/panel/gestures/contextGesture";

type Listener = (ev: any) => void;

class FakeEl implements GestureTarget {
  isConnected = true;
  classes = new Set<string>();
  listeners: Record<string, Listener[]> = {};
  addClass(...c: string[]) { c.forEach((x) => this.classes.add(x)); }
  removeClass(...c: string[]) { c.forEach((x) => this.classes.delete(x)); }
  addEventListener(type: string, fn: Listener) { (this.listeners[type] ??= []).push(fn); }
  emit(type: string, ev: any) { (this.listeners[type] ?? []).forEach((f) => f(ev)); return ev; }
}

const touch = (x: number, y: number) => ({
  touches: [{ clientX: x, clientY: y }],
  prevented: false,
  preventDefault() { this.prevented = true; },
});
const end = () => ({ touches: [], prevented: false, preventDefault() { this.prevented = true; } });

describe("attachContext", () => {
  let clock = 1000;
  let timers: { fn: () => void; at: number; id: number }[] = [];
  let el: FakeEl;
  let opened: Pos[];
  let lastScroll = 0;

  const advance = (ms: number) => {
    clock += ms;
    for (const t of timers.filter((t) => t.at <= clock)) t.fn();
    timers = timers.filter((t) => t.at > clock);
  };

  beforeEach(() => {
    clock = 1000;
    timers = [];
    opened = [];
    lastScroll = 0;
    el = new FakeEl();
    let id = 0;
    attachContext(el, (p) => opened.push(p), {
      lastScroll: () => lastScroll,
      now: () => clock,
      setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: ++id }), id),
      clearTimer: (i) => void (timers = timers.filter((t) => t.id !== i)),
    });
  });

  const contextMenu = (x = 5, y = 6) =>
    el.emit("contextmenu", { clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} });

  it("right-click opens at the pointer", () => {
    contextMenu(5, 6);
    expect(opened).toEqual([{ x: 5, y: 6 }]);
  });

  it("long-press highlights, then opens on release and swallows the click", () => {
    el.emit("touchstart", touch(10, 20));
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(true);
    expect(opened).toEqual([]);
    const ev = el.emit("touchend", end());
    expect(ev.prevented).toBe(true);
    expect(opened).toEqual([{ x: 10, y: 20 }]);
    expect(el.classes.has("is-pressing")).toBe(false);
  });

  it("a short tap does not open", () => {
    el.emit("touchstart", touch(1, 1));
    advance(200);
    const ev = el.emit("touchend", end());
    expect(ev.prevented).toBe(false);
    expect(opened).toEqual([]);
  });

  it("moving more than 10px cancels the press", () => {
    el.emit("touchstart", touch(0, 0));
    el.emit("touchmove", touch(0, 11));
    advance(600);
    expect(el.classes.has("is-pressing")).toBe(false);
    el.emit("touchend", end());
    expect(opened).toEqual([]);
  });

  it("a horizontal move (the back swipe) cancels the press and never opens", () => {
    el.emit("touchstart", touch(200, 100));
    el.emit("touchmove", touch(130, 100));
    advance(600);
    expect(el.classes.has("is-pressing")).toBe(false);
    const ev = el.emit("touchend", end());
    expect(ev.prevented).toBe(false);
    expect(opened).toEqual([]);
  });

  it("small movement keeps the press", () => {
    el.emit("touchstart", touch(0, 0));
    el.emit("touchmove", touch(3, 4));
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(true);
  });

  it("ignores a press that began during a scroll", () => {
    lastScroll = 1000;
    el.emit("touchstart", touch(0, 0));
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(false);
  });

  it("ignores a press on a detached element", () => {
    el.emit("touchstart", touch(0, 0));
    el.isConnected = false;
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(false);
  });

  it("does not fire on release if the element was detached while armed", () => {
    el.emit("touchstart", touch(0, 0));
    advance(500);
    el.isConnected = false;
    el.emit("touchend", end());
    expect(opened).toEqual([]);
  });

  it("a multi-touch start never arms", () => {
    const ev = { touches: [{ clientX: 0, clientY: 0 }, { clientX: 1, clientY: 1 }] };
    el.emit("touchstart", ev);
    advance(600);
    expect(el.classes.has("is-pressing")).toBe(false);
  });

  it("the same touch event is claimed only once", () => {
    const ev = touch(0, 0);
    el.emit("touchstart", ev);
    const other = new FakeEl();
    let n = 0;
    attachContext(other, () => n++, { lastScroll: () => 0, now: () => clock, setTimer: () => 1, clearTimer: () => {} });
    other.emit("touchstart", ev);
    other.emit("touchend", end());
    expect(n).toBe(0);
    expect(timers.length).toBe(1);
  });

  it("Android: contextmenu after a long-press touch does not open twice", () => {
    el.emit("touchstart", touch(10, 20));
    advance(500);
    contextMenu(); // armed: suppressed
    expect(opened).toEqual([]);
    el.emit("touchend", end());
    expect(opened.length).toBe(1);
    advance(100);
    contextMenu(); // just opened: suppressed
    expect(opened.length).toBe(1);
  });

  it("Android: a stray contextmenu shortly after a touch still opens once when nothing is pending", () => {
    el.emit("touchstart", touch(1, 1));
    advance(100);
    el.emit("touchend", end());
    advance(1000);
    contextMenu(7, 8);
    expect(opened).toEqual([{ x: 7, y: 8 }]);
  });

  it("a mouse right-click long after touch is never suppressed", () => {
    el.emit("touchstart", touch(10, 20));
    advance(500);
    el.emit("touchend", end());
    advance(5000);
    contextMenu(1, 2);
    expect(opened.length).toBe(2);
  });
});

describe("attachContext on a touch device (mobile)", () => {
  let clock = 1000;
  let timers: { fn: () => void; at: number; id: number }[] = [];
  let el: FakeEl;
  let opened: Pos[];
  const advance = (ms: number) => {
    clock += ms;
    for (const t of timers.filter((t) => t.at <= clock)) t.fn();
    timers = timers.filter((t) => t.at > clock);
  };

  beforeEach(() => {
    clock = 5_000_000;
    timers = [];
    opened = [];
    el = new FakeEl();
    let id = 0;
    attachContext(el, (p) => opened.push(p), {
      lastScroll: () => 0,
      mobile: true,
      now: () => clock,
      setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: ++id }), id),
      clearTimer: (i) => void (timers = timers.filter((t) => t.id !== i)),
    });
  });

  it("a native contextmenu event is swallowed and opens nothing", () => {
    const ev = el.emit("contextmenu", { clientX: 1, clientY: 2, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } });
    expect(ev.defaultPrevented && ev.stopped).toBe(true);
    expect(opened).toEqual([]);
  });

  it("hold then lift opens nothing, swallows the click and clears the highlight", () => {
    el.emit("touchstart", touch(10, 20));
    advance(500);
    expect(el.classes.has("is-pressing")).toBe(true);
    expect(el.emit("touchend", end()).prevented).toBe(true);
    expect(opened).toEqual([]);
    expect(el.classes.has("is-pressing")).toBe(false);
  });
});
