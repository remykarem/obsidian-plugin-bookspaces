import { describe, expect, it } from "vitest";
import {
  attachDragSource,
  attachDropTarget,
  attachEndDrop,
  canDropOn,
  dropZone,
  newDragState,
  resetDrag,
  subtreeLines,
  type DragEl,
  type DropInfo,
} from "../../../src/panel/gestures/dragDrop";
import { entryBlockLines, lastEntryOfPart } from "../../../src/edits/moveTargets";
import type { Row } from "../../../src/core/model";

const entry = (line: number, depth: number, title = `e${line}`): Row => ({
  kind: "entry", key: `k${line}`, line, title, label: title, depth, number: null, path: null, href: null, ext: null,
  stub: null, hasChildren: false, collapsed: false, active: false,
});

describe("dropZone", () => {
  it("entries: top quarter before, bottom quarter after, middle child", () => {
    expect(dropZone("entry", 100, 100, 40)).toBe("before");
    expect(dropZone("entry", 109, 100, 40)).toBe("before");
    expect(dropZone("entry", 120, 100, 40)).toBe("child");
    expect(dropZone("entry", 131, 100, 40)).toBe("after");
    expect(dropZone("entry", 139, 100, 40)).toBe("after");
  });
  it("parts always accept as child; zero height is child", () => {
    expect(dropZone("part", 100, 100, 40)).toBe("child");
    expect(dropZone("part", 139, 100, 40)).toBe("child");
    expect(dropZone("entry", 5, 5, 0)).toBe("child");
  });
});

describe("subtreeLines", () => {
  const rows = [entry(1, 0), entry(2, 1), entry(3, 2), entry(4, 1), entry(5, 0), entry(6, 1)];
  it("is the row plus the deeper rows right after it", () => {
    expect([...subtreeLines(rows, 0)]).toEqual([1, 2, 3, 4]);
    expect([...subtreeLines(rows, 1)]).toEqual([2, 3]);
    expect([...subtreeLines(rows, 4)]).toEqual([5, 6]);
  });
  it("stops at a part or separator and ignores non-entries", () => {
    const withPart: Row[] = [entry(1, 0), entry(2, 1), { kind: "part", key: "p", title: "P", number: null, collapsed: false, line: 3 }, entry(4, 1)];
    expect([...subtreeLines(withPart, 0)]).toEqual([1, 2]);
    expect(subtreeLines(withPart, 2).size).toBe(0);
    expect(subtreeLines(rows, 99).size).toBe(0);
  });
});

describe("entryBlockLines", () => {
  it("returns the entry's line and its descendants' lines", () => {
    const text = "- a\n  - b\n    - c\n- d\n";
    expect([...entryBlockLines(text, 0)!].sort()).toEqual([0, 1, 2]);
    expect([...entryBlockLines(text, 1)!].sort()).toEqual([1, 2]);
    expect([...entryBlockLines(text, 3)!]).toEqual([3]);
    expect(entryBlockLines(text, 9)).toBeNull();
  });
});

// A fake element: records classes and listeners, lets tests fire events.
function fakeEl(rect = { top: 100, height: 40 }) {
  const classes = new Set<string>();
  const listeners = new Map<string, (ev: any) => void>();
  const el: DragEl & { classes: Set<string>; fire(type: string, ev?: any): any } = {
    draggable: false,
    classes,
    addClass: (...c) => c.forEach((x) => classes.add(x)),
    removeClass: (...c) => c.forEach((x) => classes.delete(x)),
    getBoundingClientRect: () => rect,
    addEventListener: (type, fn) => void listeners.set(type, fn),
    fire(type, ev = {}) {
      const e = { preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; }, dataTransfer: { setData() {}, effectAllowed: "", dropEffect: "" }, ...ev, prevented: false, stopped: false };
      listeners.get(type)?.(e);
      return e;
    },
  };
  return el;
}

describe("drag source and drop target wiring", () => {
  const info: DropInfo = { kind: "entry", line: 7, title: "T" };

  it("dragstart records the source and blocked lines; dragend clears them", () => {
    const state = newDragState();
    const el = fakeEl();
    attachDragSource(el, { kind: "entry", line: 2, title: "S" }, new Set([2, 3]), state);
    expect(el.draggable).toBe(true);
    el.fire("dragstart");
    expect(state.current).toMatchObject({ line: 2 });
    expect([...state.blocked]).toEqual([2, 3]);
    expect(el.classes.has("is-dragging")).toBe(true);
    el.fire("dragend");
    expect(state.current).toBeNull();
    expect(state.blocked.size).toBe(0);
    expect(el.classes.has("is-dragging")).toBe(false);
  });

  it("dragover shows the zone class and drop reports source, zone and target", () => {
    const state = newDragState();
    state.current = { kind: "entry", line: 2, title: "S" };
    const dropped: any[] = [];
    const el = fakeEl({ top: 100, height: 40 });
    attachDropTarget(el, info, { state, onDrop: (s, z, t) => dropped.push([s, z, t]) });
    const over = el.fire("dragover", { clientY: 102 });
    expect(over.prevented).toBe(true);
    expect(el.classes.has("is-drop-before")).toBe(true);
    el.fire("dragover", { clientY: 138 });
    expect(el.classes.has("is-drop-after")).toBe(true);
    expect(el.classes.has("is-drop-before")).toBe(false);
    const source = state.current;
    el.fire("drop", { clientY: 120 });
    expect(dropped).toEqual([[source, "child", info]]);
    expect(state.current).toBeNull(); // cleared once the drop is handled
    expect(el.classes.has("is-drop-after")).toBe(false);
  });

  it("refuses a drop onto the dragged entry's own subtree, and when nothing is dragged", () => {
    const state = newDragState();
    const dropped: unknown[] = [];
    const el = fakeEl();
    attachDropTarget(el, info, { state, onDrop: () => dropped.push(1) });
    expect(el.fire("dragover", { clientY: 120 }).prevented).toBe(false); // nothing dragged
    state.current = { kind: "entry", line: 5, title: "S" };
    state.blocked = new Set([5, 7]);
    expect(el.fire("dragover", { clientY: 120 }).prevented).toBe(false); // target is inside the source
    el.fire("drop", { clientY: 120 });
    expect(dropped).toEqual([]);
    expect(canDropOn({ kind: "page", path: "a.md", title: "A" }, info, new Set([7]))).toBe(true); // pages aren't blocked
  });

  it("empty-space drop calls onDropEnd", () => {
    const state = newDragState();
    state.current = { kind: "page", path: "a.md", title: "A" };
    const got: unknown[] = [];
    const el = fakeEl();
    attachEndDrop(el, { state, onDropEnd: (s) => got.push(s) });
    expect(el.fire("dragover", { target: el }).prevented).toBe(true);
    expect(el.classes.has("is-drop-end")).toBe(true);
    const source = state.current;
    el.fire("drop", { target: el });
    expect(got).toEqual([source]);
    expect(el.classes.has("is-drop-end")).toBe(false);
    expect(state.current).toBeNull(); // cleared after the drop
  });

  it("empty-space drop ignores events that come from a row (reviewer finding)", () => {
    const state = newDragState();
    state.current = { kind: "page", path: "a.md", title: "A" };
    const got: unknown[] = [];
    const body = fakeEl();
    const row = fakeEl();
    attachEndDrop(body, { state, onDropEnd: (s) => got.push(s) });
    expect(body.fire("dragover", { target: row }).prevented).toBe(false);
    body.fire("drop", { target: row });
    expect(got).toEqual([]);
    expect(state.current).not.toBeNull();
  });

  it("a row that refuses a drop still stops it reaching the panel background", () => {
    const state = newDragState();
    state.current = { kind: "entry", line: 5, title: "S" };
    state.blocked = new Set([5, 7]);
    const el = fakeEl();
    attachDropTarget(el, info, { state, onDrop: () => {} });
    const over = el.fire("dragover", { clientY: 120 });
    expect(over.prevented).toBe(false); // refused: no drop cursor
    expect(over.stopped).toBe(true); // but the background must not get it either
    expect(el.fire("drop", { clientY: 120 }).stopped).toBe(true);
  });

  it("resetDrag forgets the source and the blocked lines", () => {
    const state = newDragState();
    state.current = { kind: "entry", line: 1, title: "S" };
    state.blocked = new Set([1]);
    resetDrag(state);
    expect(state.current).toBeNull();
    expect(state.blocked.size).toBe(0);
  });
});

describe("lastEntryOfPart", () => {
  const text = "- pre\n# A\n- a1\n  - a1x\n- a2\n---\n# B\n# C\n- c1\n";
  it("is the last top-level entry before the next part", () => {
    expect(lastEntryOfPart(text, 1)!.title).toBe("a2");
    expect(lastEntryOfPart(text, 7)!.title).toBe("c1");
  });
  it("is null for an empty part or a line that is not a part", () => {
    expect(lastEntryOfPart(text, 6)).toBeNull();
    expect(lastEntryOfPart(text, 2)).toBeNull();
  });
});

describe("dragging a part", () => {
  const part = { kind: "part" as const, line: 4, title: "B" };
  it("may land only on another part heading, never on entries or itself", () => {
    expect(canDropOn(part, { kind: "part", line: 0, title: "A" }, new Set([4]))).toBe(true);
    expect(canDropOn(part, { kind: "part", line: 4, title: "B" }, new Set([4]))).toBe(false);
    expect(canDropOn(part, { kind: "entry", line: 1, title: "x", depth: 0 }, new Set())).toBe(false);
  });
  it("entries and separators may still land on a part", () => {
    const info = { kind: "part" as const, line: 0, title: "A" };
    expect(canDropOn({ kind: "entry", line: 2, title: "e" }, info, new Set())).toBe(true);
    expect(canDropOn({ kind: "separator", line: 2 }, info, new Set())).toBe(true);
  });
});
