import { beforeEach, describe, expect, it } from "vitest";
import { attachContext, longPressBusy, type GestureTarget } from "../../../src/panel/gestures/contextGesture";
import { newDragState, type DragSource, type DropInfo, type Zone } from "../../../src/panel/gestures/dragDrop";
import { DEAD_ZONE_PX, EDGE_PX, RAMP_MS, edgeSpeed, MAX_SCROLL_PX, TouchDrag, type DropEl, type Ghost } from "../../../src/panel/gestures/touchDrag";

type Listener = (ev: any) => void;

class FakeEl implements GestureTarget, DropEl {
  isConnected = true;
  classes = new Set<string>();
  listeners: Record<string, { fn: Listener; passive?: boolean }[]> = {};
  constructor(public parentElement: FakeEl | null = null, public rect = { top: 0, bottom: 0, height: 0 }) {}
  addClass(...c: string[]) { c.forEach((x) => this.classes.add(x)); }
  removeClass(...c: string[]) { c.forEach((x) => this.classes.delete(x)); }
  addEventListener(type: string, fn: Listener, o?: { passive?: boolean }) { (this.listeners[type] ??= []).push({ fn, passive: o?.passive }); }
  removeEventListener(type: string, fn: Listener) { this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l.fn !== fn); }
  getBoundingClientRect() { return this.rect; }
  emit(type: string, ev: any) { [...(this.listeners[type] ?? [])].forEach((l) => l.fn(ev)); return ev; }
  count(type: string) { return (this.listeners[type] ?? []).length; }
}

const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }], cancelable: true, prevented: false, preventDefault() { this.prevented = true; } });
const end = () => ({ touches: [], cancelable: true, prevented: false, preventDefault() { this.prevented = true; } });

const entry = (line: number, depth = 0): DropInfo => ({ kind: "entry", line, title: `t${line}`, depth });
const src = (line: number): DragSource => ({ kind: "entry", line, title: `t${line}` });

describe("edgeSpeed", () => {
  it("is zero in the middle, grows toward each edge and is capped", () => {
    expect(edgeSpeed(300, 0, 600)).toBe(0);
    expect(edgeSpeed(EDGE_PX, 0, 600)).toBe(0);
    expect(edgeSpeed(EDGE_PX / 2, 0, 600)).toBe(-MAX_SCROLL_PX / 2);
    expect(edgeSpeed(0, 0, 600)).toBe(-MAX_SCROLL_PX);
    expect(edgeSpeed(-30, 0, 600)).toBe(-MAX_SCROLL_PX);
    expect(edgeSpeed(600 - EDGE_PX / 2, 0, 600)).toBe(MAX_SCROLL_PX / 2);
    expect(edgeSpeed(610, 0, 600)).toBe(MAX_SCROLL_PX);
  });
});

describe("TouchDrag", () => {
  let body: FakeEl, row: FakeEl, title: FakeEl, other: FakeEl;
  let td: TouchDrag;
  let state = newDragState();
  let hit: FakeEl | null;
  let ghosts: { text: string; moves: [number, number][]; removed: boolean }[];
  let scrolled: number[];
  let frames: (() => void)[];
  let vibrated: number;
  let clock: number;
  let locks: boolean[];
  let drops: [DragSource, Zone, DropInfo][];
  let endDrops: DragSource[];

  beforeEach(() => {
    state = newDragState();
    body = new FakeEl(null, { top: 100, bottom: 700, height: 600 });
    row = new FakeEl(body, { top: 300, bottom: 340, height: 40 });
    title = new FakeEl(row);
    other = new FakeEl(body, { top: 400, bottom: 440, height: 40 });
    hit = null;
    ghosts = [];
    scrolled = [];
    frames = [];
    vibrated = 0;
    clock = 5000;
    locks = [];
    drops = [];
    endDrops = [];
    td = new TouchDrag(
      {
        body,
        elementFromPoint: () => hit,
        scrollBy: (dy) => scrolled.push(dy),
        createGhost: (text): Ghost => {
          const g = { text, moves: [] as [number, number][], removed: false };
          ghosts.push(g);
          return { move: (x, y) => g.moves.push([x, y]), remove: () => (g.removed = true) };
        },
        requestFrame: (fn) => frames.push(fn),
        cancelFrame: (id) => void (frames[id - 1] = () => {}),
        vibrate: () => void vibrated++,
        now: () => clock,
        lock: (on) => void locks.push(on),
      },
      state,
    );
    td.bind({ onDrop: (s, z, t) => drops.push([s, z, t]), onDropEnd: (s) => endDrops.push(s) });
    td.addTarget(row, entry(5));
  });

  const begin = (source = src(1), blocked = new Set<number>()) => {
    const dragged = new FakeEl(body);
    const h = td.hook({ el: dragged, source, blocked });
    expect(h.begin(10, 400)).toBe(true);
    return { dragged, h };
  };

  it("starting shows the ghost with the row's text, dims the row, buzzes and sets the shared state", () => {
    const { dragged } = begin({ kind: "entry", line: 1, title: "a", label: "Shown" }, new Set([1]));
    expect(ghosts.map((g) => g.text)).toEqual(["Shown"]);
    expect(ghosts[0].moves).toEqual([[10, 400]]);
    expect(dragged.classes.has("is-dragging")).toBe(true);
    expect(vibrated).toBe(1);
    expect(state.current?.kind).toBe("entry");
    expect(state.blocked.has(1)).toBe(true);
    expect(td.dragging).toBe(true);
  });

  it("a separator ghost says ---", () => {
    begin({ kind: "separator", line: 3 });
    expect(ghosts[0].text).toBe("---");
  });

  it("the ghost follows the finger", () => {
    const { h } = begin();
    h.move(30, 40);
    expect(ghosts[0].moves).toEqual([[10, 400], [30, 40]]);
  });

  it("finds the row under the finger through its children, with the zone from the finger's Y", () => {
    const { h } = begin();
    hit = title;
    h.move(5, 302);
    expect(row.classes.has("is-drop-before")).toBe(true);
    h.move(5, 320);
    expect(row.classes.has("is-drop-child")).toBe(true);
    expect(row.classes.has("is-drop-before")).toBe(false);
    h.move(5, 338);
    expect(row.classes.has("is-drop-after")).toBe(true);
  });

  it("moving off the row clears the indicator", () => {
    const { h } = begin();
    hit = row;
    h.move(5, 320);
    hit = null;
    h.move(5, 330);
    expect([...row.classes]).toEqual([]);
  });

  it("releasing over a row drops with its zone and info, then cleans up", () => {
    const { dragged, h } = begin();
    hit = row;
    h.move(5, 338);
    h.end();
    expect(drops).toEqual([[src(1), "after", entry(5)]]);
    expect(ghosts[0].removed).toBe(true);
    expect(dragged.classes.has("is-dragging")).toBe(false);
    expect(row.classes.size).toBe(0);
    expect(state.current).toBeNull();
    expect(td.dragging).toBe(false);
  });

  it("a blocked row (own subtree) shows nothing and a release there drops nothing", () => {
    const { h } = begin(src(1), new Set([5]));
    hit = row;
    h.move(5, 320);
    expect(row.classes.size).toBe(0);
    h.end();
    expect(drops).toEqual([]);
    expect(endDrops).toEqual([]);
  });

  it("a separator is refused on a nested row; a part only means 'before' on a part", () => {
    td.addTarget(other, { kind: "part", line: 9, title: "P" });
    let d = begin({ kind: "separator", line: 2 });
    td.addTarget(row, entry(5, 1));
    hit = row;
    d.h.move(5, 320);
    expect(row.classes.size).toBe(0);
    d.h.cancel();
    d = begin({ kind: "part", line: 3, title: "Q" });
    hit = other;
    d.h.move(5, 420);
    expect(other.classes.has("is-drop-before")).toBe(true);
    d.h.end();
    expect(drops[0][1]).toBe("before");
  });

  it("releasing over empty space of the list drops at the end of the book", () => {
    const { h } = begin();
    hit = body;
    h.move(5, 650);
    expect(body.classes.has("is-drop-end")).toBe(true);
    h.end();
    expect(endDrops).toEqual([src(1)]);
    expect(body.classes.has("is-drop-end")).toBe(false);
  });

  it("an unrelated element (not a row, not the list) is no target", () => {
    const { h } = begin();
    hit = new FakeEl(body);
    h.move(5, 650);
    h.end();
    expect(drops).toEqual([]);
    expect(endDrops).toEqual([]);
  });

  it("cancel cleans up and drops nothing", () => {
    const { dragged, h } = begin();
    hit = row;
    h.move(5, 320);
    h.cancel();
    expect(drops).toEqual([]);
    expect(ghosts[0].removed).toBe(true);
    expect(dragged.classes.has("is-dragging")).toBe(false);
    expect(row.classes.size).toBe(0);
    expect(state.current).toBeNull();
  });

  it("a second drag cannot start while one is active", () => {
    begin();
    expect(td.hook({ el: new FakeEl(), source: src(2), blocked: new Set() }).begin(0, 0)).toBe(false);
  });

  it("near the bottom edge it scrolls down every frame, ramping up over RAMP_MS, and stops on release", () => {
    const { h } = begin();
    h.move(5, 700 - 12); // 12px from the bottom: 7/10 of the max at full ramp
    expect(frames).toHaveLength(1);
    frames[0]();
    expect(scrolled).toEqual([2]); // quarter speed at first
    clock += RAMP_MS / 2;
    frames[1]();
    expect(scrolled[1]).toBe(4);
    clock += RAMP_MS;
    frames[2]();
    expect(scrolled[2]).toBe(8);
    h.move(5, 700);
    frames[3]();
    expect(scrolled[3]).toBe(MAX_SCROLL_PX);
    h.end();
    const n = scrolled.length;
    frames[4]?.();
    expect(scrolled.length).toBe(n);
  });

  it("does not auto-scroll until the finger has moved DEAD_ZONE_PX since the drag began", () => {
    const { h } = begin(); // began at (10, 400)
    h.move(10, 698); // at the edge, but far from the start? start is 298px away
    expect(frames).toHaveLength(1);
    h.cancel();
    frames = [];
    td.hook({ el: new FakeEl(body), source: src(2), blocked: new Set() }).begin(10, 695); // starts at the edge
    expect(frames).toHaveLength(0);
    td.move(10, 695 + DEAD_ZONE_PX - 2);
    expect(frames).toHaveLength(0);
    td.move(10, 695 + DEAD_ZONE_PX + 1);
    expect(frames).toHaveLength(1);
    frames[0]();
    expect(scrolled).toEqual([3]);
  });

  it("locks native scrolling for the whole drag and releases it on drop, cancel and redraw", () => {
    const first = begin();
    expect(locks).toEqual([true]);
    first.h.end();
    expect(locks).toEqual([true, false]);
    const second = begin();
    second.h.cancel();
    expect(locks).toEqual([true, false, true, false]);
    begin();
    td.cancel(); // a redraw
    expect(locks).toEqual([true, false, true, false, true, false]);
    td.cancel();
    expect(locks).toHaveLength(6); // idempotent
  });

  it("a hold alone locks and a hold that ends without a drag unlocks", () => {
    const h = td.hook({ el: new FakeEl(body), source: src(1), blocked: new Set() });
    h.hold?.(true);
    h.hold?.(false);
    expect(locks).toEqual([true, false]);
  });

  it("a scroll during a drag, or just after it, is ours and not the user's", () => {
    expect(td.ownScroll()).toBe(false);
    const { h } = begin();
    expect(td.ownScroll()).toBe(true);
    h.end();
    expect(td.ownScroll()).toBe(true); // the last auto-scroll event may still arrive
    clock += 1000;
    expect(td.ownScroll()).toBe(false);
  });

  it("near the top edge it scrolls up; the target is re-found after each scroll", () => {
    const { h } = begin();
    h.move(5, 104);
    hit = row;
    frames[0]();
    expect(scrolled[0]).toBeLessThan(0);
    expect(row.classes.size).toBe(1);
  });

  it("does not scroll in the middle, and stops when the finger leaves the edge band", () => {
    const { h } = begin();
    h.move(5, 400);
    expect(frames).toHaveLength(0);
    h.move(5, 690);
    h.move(5, 400);
    frames[0]();
    expect(scrolled).toEqual([]);
  });
});

let epoch = 1_000_000_000;

describe("hold then drag, wired through attachContext", () => {
  let locks: boolean[];
  let clock: number, timers: { fn: () => void; at: number; id: number }[];
  let el: FakeEl, body: FakeEl, target: FakeEl;
  let td: TouchDrag;
  let opened: unknown[], drops: unknown[][], cancelled: number, hit: FakeEl | null, ghostsRemoved: number;

  const advance = (ms: number) => {
    clock += ms;
    for (const t of timers.filter((t) => t.at <= clock)) t.fn();
    timers = timers.filter((t) => t.at > clock);
  };
  const hold = (x = 50, y = 50) => (el.emit("touchstart", touch(x, y)), advance(500));
  // The live (non-passive) touchmove listener is the one added last.
  const move = (x: number, y: number, ev: any = touch(x, y)) => el.emit("touchmove", ev);

  beforeEach(() => {
    clock = epoch += 10_000_000; // contextGesture keeps module-level timestamps
    timers = [];
    opened = [];
    drops = [];
    cancelled = 0;
    locks = [];
    ghostsRemoved = 0;
    hit = null;
    body = new FakeEl(null, { top: 0, bottom: 800, height: 800 });
    el = new FakeEl(body, { top: 40, bottom: 80, height: 40 });
    target = new FakeEl(body, { top: 100, bottom: 140, height: 40 });
    const state = newDragState();
    td = new TouchDrag(
      {
        body,
        elementFromPoint: () => hit,
        scrollBy: () => {},
        createGhost: () => ({ move: () => {}, remove: () => void ghostsRemoved++ }),
        requestFrame: () => 1,
        cancelFrame: () => {},
        vibrate: () => {},
        now: () => clock,
        lock: (on) => void locks.push(on),
      },
      state,
    );
    td.bind({ onDrop: (...a) => drops.push(a), onDropEnd: (...a) => drops.push(a) });
    td.addTarget(target, entry(7));
    const hook = td.hook({ el, source: src(1), blocked: new Set() });
    const real = hook.cancel;
    hook.cancel = () => (cancelled++, real());
    let id = 0;
    attachContext(el, (p) => opened.push(p), {
      lastScroll: () => 0,
      now: () => clock,
      setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: ++id }), id),
      clearTimer: (i) => void (timers = timers.filter((t) => t.id !== i)),
      mobile: true,
      drag: hook,
    });
  });

  it("asks for a non-passive touchmove at touchstart (before the hold), and removes it after", () => {
    el.emit("touchstart", touch(50, 50));
    expect(el.listeners.touchmove.filter((l) => l.passive === false)).toHaveLength(1);
    advance(500);
    expect(el.listeners.touchmove.filter((l) => l.passive === false)).toHaveLength(1);
    el.emit("touchend", end());
    expect(el.listeners.touchmove.filter((l) => l.passive === false)).toHaveLength(0);
  });

  it("hold, then move: a drag starts, the move is prevented, release drops (no menu, click swallowed)", () => {
    hold();
    const m = move(50, 90);
    expect(m.prevented).toBe(true);
    expect(td.dragging).toBe(true);
    hit = target;
    const m2 = move(50, 120);
    expect(m2.prevented).toBe(true);
    expect(longPressBusy(clock)).toBe(true);
    const up = el.emit("touchend", end());
    expect(up.prevented).toBe(true);
    expect(drops).toEqual([[src(1), "child", entry(7)]]);
    expect(opened).toEqual([]);
    expect(td.dragging).toBe(false);
    expect(el.classes.has("is-pressing")).toBe(false);
  });

  it("hold, then lift without moving: no menu, no click, nothing dragged", () => {
    hold(10, 20);
    const m = move(13, 24);
    expect(m.prevented).toBe(true); // armed: the list must not scroll under the hold
    expect(td.dragging).toBe(false);
    const up = el.emit("touchend", end());
    expect(up.prevented).toBe(true);
    expect(opened).toEqual([]);
    expect(drops).toEqual([]);
  });

  it("moving before the hold completes cancels the press and never prevents the scroll", () => {
    el.emit("touchstart", touch(50, 50));
    const m = move(50, 90);
    advance(600);
    expect(m.prevented).toBe(false);
    expect(td.dragging).toBe(false);
    expect(el.classes.has("is-pressing")).toBe(false);
    el.emit("touchend", end());
    expect(opened).toEqual([]);
  });

  it("a hold that began during a scroll never arms, so a later move is not a drag", () => {
    const e2 = new FakeEl(body);
    attachContext(e2, () => {}, { lastScroll: () => clock, now: () => clock, setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: 99 }), 99), clearTimer: () => {}, drag: td.hook({ el: e2, source: src(2), blocked: new Set() }) });
    e2.emit("touchstart", touch(0, 0));
    advance(500);
    e2.emit("touchmove", touch(0, 50));
    expect(td.dragging).toBe(false);
  });

  it("a second finger during the drag cancels it without dropping", () => {
    hold();
    move(50, 90);
    hit = target;
    move(50, 120, { ...touch(50, 120), touches: [{ clientX: 50, clientY: 120 }, { clientX: 5, clientY: 5 }] });
    expect(td.dragging).toBe(false);
    el.emit("touchend", end());
    expect(drops).toEqual([]);
    expect(opened).toEqual([]);
    expect(ghostsRemoved).toBe(1);
  });

  it("a second finger landing on the row cancels the drag", () => {
    hold();
    move(50, 90);
    el.emit("touchstart", { ...touch(5, 5), touches: [{ clientX: 50, clientY: 90 }, { clientX: 5, clientY: 5 }] });
    expect(td.dragging).toBe(false);
    expect(ghostsRemoved).toBe(1);
  });

  it("touchcancel mid-drag cleans up, drops nothing, and releases the busy flag", () => {
    hold();
    move(50, 90);
    el.emit("touchcancel", {});
    expect(td.dragging).toBe(false);
    expect(ghostsRemoved).toBe(1);
    expect(drops).toEqual([]);
    advance(2000);
    expect(longPressBusy(clock)).toBe(false);
    expect(el.listeners.touchmove.filter((l) => l.passive === false)).toHaveLength(0);
  });

  it("the nav is locked from the arm, and unlocked on a drop, a cancelled hold and touchcancel", () => {
    el.emit("touchstart", touch(0, 0));
    expect(locks).toEqual([]); // not before the hold completes
    advance(500);
    expect(locks).toEqual([true]);
    el.emit("touchend", end()); // lifted without moving
    expect(locks).toEqual([true, false]);
    hold();
    move(50, 90);
    el.emit("touchend", end());
    expect(locks).toEqual([true, false, true, false]);
    hold();
    el.emit("touchcancel", {});
    expect(locks).toEqual([true, false, true, false, true, false]);
  });

  it("moving before the hold completes never locks the list", () => {
    el.emit("touchstart", touch(0, 0));
    el.emit("touchmove", touch(0, 40));
    advance(600);
    expect(locks).toEqual([]);
  });

  it("after a drop the back swipe stays quiet for a second", () => {
    hold();
    move(50, 90);
    el.emit("touchend", end());
    expect(longPressBusy(clock + 500)).toBe(true);
    expect(longPressBusy(clock + 1500)).toBe(false);
  });

  it("a refused drag start (no target info) falls back to cancelling the press", () => {
    const refusing = new FakeEl(body);
    attachContext(refusing, () => {}, {
      lastScroll: () => 0, now: () => clock,
      setTimer: (fn, ms) => (timers.push({ fn, at: clock + ms, id: 98 }), 98), clearTimer: () => {},
      mobile: true,
      drag: { begin: () => false, move: () => {}, end: () => {}, cancel: () => {} },
    });
    refusing.emit("touchstart", touch(0, 0));
    advance(500);
    const m = refusing.emit("touchmove", touch(0, 40));
    expect(refusing.classes.has("is-pressing")).toBe(false);
  });
});
