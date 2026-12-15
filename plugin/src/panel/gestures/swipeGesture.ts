import type { GestureTarget } from "./contextGesture";

export type SwipeDirection = "left" | "right";

export interface SwipeDeps {
  /** When the list last scrolled (ms); a touch that scrolled the list is never a swipe. */
  lastScroll: () => number;
  /** True while a long-press is armed or just opened a menu; such a touch is never a swipe. */
  busy?: (now: number) => boolean;
  /** True for a touch target that must never start a swipe (e.g. a horizontally scrolling strip). */
  ignore?: (target: EventTarget | null) => boolean;
  now?: () => number;
}

/**
 * Is `target` inside the entry toolbar or any other horizontally scrollable element below `boundary`?
 * A touch that starts there scrolls that element sideways, so it is never a back swipe.
 */
export function isInHorizontalScroller(target: EventTarget | null, boundary: Element): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== boundary; el = el.parentElement) {
    if (el.classList.contains("bookspaces-entry-toolbar")) return true;
    const ox = el.ownerDocument.defaultView?.getComputedStyle(el).overflowX;
    if (ox === "auto" || ox === "scroll") return true;
  }
  return false;
}

const MIN_TRAVEL_PX = 60;
const MAX_DURATION_MS = 600;
const DOMINANCE = 2; // |dx| must exceed DOMINANCE * |dy|
const SCROLL_LOCK_PX = 10; // vertical travel before the swipe locks in means the user is scrolling
const MAX_REST_MS = 300; // a finger that rests this long before moving is pressing, not swiping

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SwipeGesture {
  touchStart(ev: any): void;
  touchMove(ev: any): void;
  touchEnd(ev: any): void;
  cancel(): void;
}

/**
 * Pure horizontal-swipe recogniser. A swipe is a single finger that travels at least
 * 60 px mostly sideways within 600 ms, starting to move within 300 ms. Vertical scrolling,
 * multi-touch, slow drags, rests and long-presses (via `busy`) never count. Scrolling is
 * never prevented.
 */
export function createSwipe(onSwipe: (dir: SwipeDirection) => void, deps: SwipeDeps): SwipeGesture {
  return new Swipe(onSwipe, deps);
}

class Swipe implements SwipeGesture {
  private now: () => number;
  private tracking = false;
  private moved = false;
  private startX = 0;
  private startY = 0;
  private startAt = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private onSwipe: (dir: SwipeDirection) => void,
    private deps: SwipeDeps,
  ) {
    this.now = deps.now ?? (() => Date.now());
  }

  cancel = (): void => {
    this.tracking = false;
  };

  touchStart(ev: any): void {
    if (ev.touches.length !== 1 || this.deps.ignore?.(ev.target ?? null)) return this.cancel();
    const t = ev.touches[0];
    this.tracking = true;
    this.moved = false;
    this.startX = this.lastX = t.clientX;
    this.startY = this.lastY = t.clientY;
    this.startAt = this.now();
  }

  touchMove(ev: any): void {
    if (!this.tracking) return;
    if (ev.touches.length !== 1) return this.cancel();
    const t = ev.touches[0];
    this.lastX = t.clientX;
    this.lastY = t.clientY;
    const dx = Math.abs(this.lastX - this.startX);
    const dy = Math.abs(this.lastY - this.startY);
    if (dx <= SCROLL_LOCK_PX && dy <= SCROLL_LOCK_PX) return; // still within the tap/press tolerance
    // Rested first: a long-press (which the move has just cancelled), not a swipe.
    if (!this.moved && this.now() - this.startAt > MAX_REST_MS) return this.cancel();
    this.moved = true;
    // Mostly vertical early on: the finger is scrolling, not swiping.
    if (dy > SCROLL_LOCK_PX && dx <= DOMINANCE * dy) this.cancel();
  }

  touchEnd(): void {
    if (!this.tracking) return;
    this.cancel();
    const t = this.now();
    if (t - this.startAt > MAX_DURATION_MS) return;
    if (this.deps.lastScroll() >= this.startAt) return;
    if (this.deps.busy?.(t)) return;
    const dx = this.lastX - this.startX;
    const dy = this.lastY - this.startY;
    if (Math.abs(dx) < MIN_TRAVEL_PX || Math.abs(dx) <= DOMINANCE * Math.abs(dy)) return;
    this.onSwipe(dx < 0 ? "left" : "right");
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** Listen for swipes on `el`. Listeners are passive so scrolling is never blocked. */
export function attachSwipe(el: GestureTarget, onSwipe: (dir: SwipeDirection) => void, deps: SwipeDeps): void {
  const g = createSwipe(onSwipe, deps);
  el.addEventListener("touchstart", (ev) => g.touchStart(ev), { passive: true });
  el.addEventListener("touchmove", (ev) => g.touchMove(ev), { passive: true });
  el.addEventListener("touchend", (ev) => g.touchEnd(ev), { passive: true });
  el.addEventListener("touchcancel", g.cancel, { passive: true });
}
