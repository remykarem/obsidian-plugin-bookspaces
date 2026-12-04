// Touch drag and drop for the nav: hold a row, then drag it (see contextGesture.ts for the hold).
// No Obsidian imports, and every DOM or timer access goes through `TouchDragDeps`, so it is tested
// with fake elements. What a drop DOES is decided elsewhere (the same handler as the desktop drop).

import type { DragHook } from "./contextGesture";
import {
  canDropOn,
  clearDropClasses,
  resetDrag,
  sourceText,
  zoneFor,
  type DragSource,
  type DragState,
  type DropInfo,
  type Zone,
} from "./dragDrop";

/** The floating copy of the dragged row that follows the finger. */
export interface Ghost {
  move(x: number, y: number): void;
  remove(): void;
}

/** An element in the hit test: only its parent chain is read. */
export interface PointEl {
  parentElement: PointEl | null;
}

/** A row (or the body) that shows drop feedback. */
export interface DropEl extends PointEl {
  addClass(...c: string[]): void;
  removeClass(...c: string[]): void;
  getBoundingClientRect(): { top: number; bottom: number; height: number };
}

export interface TouchDragDeps {
  elementFromPoint(x: number, y: number): PointEl | null;
  /** The scrolling list: dropping on it (not on a row) means "end of the book"; it auto-scrolls near its edges. */
  body: DropEl;
  scrollBy(dy: number): void;
  createGhost(text: string): Ghost;
  requestFrame(fn: () => void): number;
  cancelFrame(id: number): void;
  vibrate(): void;
  now(): number;
  /** Lock (or unlock) native scrolling of the nav; the list keeps its scroll position. */
  lock(on: boolean): void;
}

/** What a drop does; set by the wiring each render so it acts on the book on show. */
export interface DropHandlers {
  onDrop(source: DragSource, zone: Zone, target: DropInfo): void;
  onDropEnd(source: DragSource): void;
}

/** One row as a drag source. */
export interface TouchSource {
  el: DropEl;
  source: DragSource;
  blocked: Set<number>;
}

export const EDGE_PX = 40;
export const MAX_SCROLL_PX = 12; // per frame, at the very edge
export const DEAD_ZONE_PX = 12; // the finger must have travelled this far since the drag began before it auto-scrolls
export const RAMP_MS = 200; // speed grows from a quarter to full over this long
const MIN_RAMP = 0.25;
const QUIET_MS = 150; // a scroll event this soon after a drag is still ours

/** What the finger is over: a row it may land on (with the zone), or the empty end of the list. */
type Target = { el: DropEl; row: DropInfo; zone: Zone } | { el: DropEl; row?: undefined };

interface Active extends TouchSource {
  ghost: Ghost;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  target: Target | null;
  frame: number | undefined;
  scrollSince: number | undefined;
}

/** Scroll speed (px per frame, negative = up) for a finger at `y` in a list spanning `top`..`bottom`; `ramp` is 0..1. */
export function edgeSpeed(y: number, top: number, bottom: number, ramp = 1): number {
  const into = (d: number) => Math.max(1, Math.round((MAX_SCROLL_PX * ramp * Math.min(EDGE_PX - d, EDGE_PX)) / EDGE_PX));
  if (y - top < EDGE_PX) return -into(y - top);
  if (bottom - y < EDGE_PX) return into(bottom - y);
  return 0;
}

export class TouchDrag {
  private targets = new WeakMap<object, DropInfo>();
  private active: Active | null = null;
  private handlers: DropHandlers = { onDrop: () => {}, onDropEnd: () => {} };
  private locked = false;
  private releasedAt = -Infinity;

  constructor(
    private deps: TouchDragDeps,
    private state: DragState,
  ) {}

  get dragging(): boolean {
    return this.active !== null;
  }

  /** True for a scroll event our own hold, drag or auto-scroll caused (so it is not a user scroll). */
  ownScroll(): boolean {
    return this.locked || this.deps.now() - this.releasedAt < QUIET_MS;
  }

  /** Lock the nav's native scrolling (a hold is armed or a drag runs), or release it. Never throws. */
  private setLock(on: boolean): void {
    if (on === this.locked) return;
    this.locked = on;
    if (!on) this.releasedAt = this.deps.now();
    this.deps.lock(on);
  }

  bind(handlers: DropHandlers): void {
    this.handlers = handlers;
  }

  /** Make `el` a row the finger can drop on. */
  addTarget(el: DropEl, info: DropInfo): void {
    this.targets.set(el, info);
  }

  /** The long-press hook for one row. */
  hook(row: TouchSource): DragHook {
    return {
      hold: (on) => this.setLock(on),
      begin: (x, y) => this.start(row, x, y),
      move: (x, y) => this.move(x, y),
      end: () => this.end(),
      cancel: () => this.cancel(),
    };
  }

  private start(row: TouchSource, x: number, y: number): boolean {
    if (this.active) return false;
    this.setLock(true);
    this.state.current = row.source;
    this.state.blocked = row.blocked;
    row.el.addClass("is-dragging");
    this.active = { ...row, ghost: this.deps.createGhost(sourceText(row.source)), x, y, fromX: x, fromY: y, target: null, frame: undefined, scrollSince: undefined };
    this.deps.vibrate();
    this.move(x, y);
    return true;
  }

  move(x: number, y: number): void {
    const a = this.active;
    if (!a) return;
    a.x = x;
    a.y = y;
    a.ghost.move(x, y);
    this.retarget(a);
    this.scrollIfNearEdge(a);
  }

  /** Drop where the finger is (if that is a valid place), then clean up. */
  end(): void {
    const a = this.active;
    if (!a) return;
    const { target } = a;
    this.finish(a);
    if (!target) return;
    if (target.row) this.handlers.onDrop(a.source, target.zone, target.row);
    else this.handlers.onDropEnd(a.source);
  }

  cancel(): void {
    if (this.active) this.finish(this.active);
    this.setLock(false);
  }

  private finish(a: Active): void {
    this.active = null;
    if (a.frame !== undefined) this.deps.cancelFrame(a.frame);
    this.clearFeedback(a);
    a.ghost.remove();
    a.el.removeClass("is-dragging");
    resetDrag(this.state);
    this.setLock(false);
  }

  private clearFeedback(a: Active): void {
    if (!a.target) return;
    clearDropClasses(a.target.el);
    a.target.el.removeClass("is-drop-end");
    a.target = null;
  }

  /** The row (or list end) under the finger; the ghost never blocks it (pointer-events: none). */
  private hit(x: number, y: number): Target | null {
    const start = this.deps.elementFromPoint(x, y);
    if (start === (this.deps.body as PointEl)) return { el: this.deps.body };
    for (let el = start; el; el = el.parentElement) {
      const row = this.targets.get(el);
      if (row) return this.rowTarget(el as DropEl, row, y);
    }
    return null;
  }

  private rowTarget(el: DropEl, row: DropInfo, y: number): Target | null {
    if (!canDropOn(this.state.current, row, this.state.blocked)) return null;
    const r = el.getBoundingClientRect();
    return { el, row, zone: zoneFor(this.state.current, row.kind, y, r.top, r.height) };
  }

  private retarget(a: Active): void {
    const next = this.hit(a.x, a.y);
    this.clearFeedback(a);
    a.target = next;
    if (!next) return;
    next.el.addClass(next.row ? `is-drop-${next.zone}` : "is-drop-end");
  }

  /** While the finger is near the top or bottom of the list, scroll it every frame. */
  private scrollIfNearEdge(a: Active): void {
    if (a.frame !== undefined || this.speed(a) === 0) return;
    a.scrollSince = this.deps.now();
    a.frame = this.deps.requestFrame(() => this.tick(a));
  }

  /** 0 until the finger has travelled DEAD_ZONE_PX; then the edge speed, ramped up over RAMP_MS. */
  private speed(a: Active): number {
    if (Math.hypot(a.x - a.fromX, a.y - a.fromY) < DEAD_ZONE_PX) return 0;
    const since = a.scrollSince ?? this.deps.now();
    const ramp = Math.min(1, Math.max(MIN_RAMP, (this.deps.now() - since) / RAMP_MS));
    const r = this.deps.body.getBoundingClientRect();
    return edgeSpeed(a.y, r.top, r.bottom, ramp);
  }

  private tick(a: Active): void {
    a.frame = undefined;
    if (this.active !== a) return;
    const dy = this.speed(a);
    if (dy === 0) return void (a.scrollSince = undefined);
    this.deps.scrollBy(dy);
    this.retarget(a); // the list moved under a still finger
    a.frame = this.deps.requestFrame(() => this.tick(a));
  }
}
