import type { GestureTarget } from "./contextGesture";

export type SwipeDirection = "left" | "right";

export interface SwipeDeps {
  /** When the list last scrolled (ms); a touch that scrolled the list is never a swipe. */
  lastScroll: () => number;
  /** True while a long-press is armed or just opened a menu; such a touch is never a swipe. */
  busy?: (now: number) => boolean;
  now?: () => number;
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
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Pure horizontal-swipe recogniser. A swipe is a single finger that travels at least
 * 60 px mostly sideways within 600 ms, starting to move within 300 ms. Vertical scrolling,
 * multi-touch, slow drags, rests and long-presses (via `busy`) never count. Scrolling is
 * never prevented.
 */
export function createSwipe(onSwipe: (dir: SwipeDirection) => void, deps: SwipeDeps): SwipeGesture {
  const now = deps.now ?? (() => Date.now());
  let tracking = false;
  let startX = 0;
  let startY = 0;
  let startAt = 0;
  let lastX = 0;
  let lastY = 0;
  let moved = false;

  const cancel = () => {
    tracking = false;
  };

  return {
    cancel,
    touchStart(ev) {
      if (ev.touches.length !== 1) return cancel();
      const t = ev.touches[0];
      tracking = true;
      moved = false;
      startX = lastX = t.clientX;
      startY = lastY = t.clientY;
      startAt = now();
    },
    touchMove(ev) {
      if (!tracking) return;
      if (ev.touches.length !== 1) return cancel();
      const t = ev.touches[0];
      lastX = t.clientX;
      lastY = t.clientY;
      const dx = Math.abs(lastX - startX);
      const dy = Math.abs(lastY - startY);
      if (dx <= SCROLL_LOCK_PX && dy <= SCROLL_LOCK_PX) return; // still within the tap/press tolerance
      // Rested first: a long-press (which the move has just cancelled), not a swipe.
      if (!moved && now() - startAt > MAX_REST_MS) return cancel();
      moved = true;
      // Mostly vertical early on: the finger is scrolling, not swiping.
      if (dy > SCROLL_LOCK_PX && dx <= DOMINANCE * dy) cancel();
    },
    touchEnd() {
      if (!tracking) return;
      cancel();
      const t = now();
      if (t - startAt > MAX_DURATION_MS) return;
      if (deps.lastScroll() >= startAt) return;
      if (deps.busy?.(t)) return;
      const dx = lastX - startX;
      const dy = lastY - startY;
      if (Math.abs(dx) < MIN_TRAVEL_PX || Math.abs(dx) <= DOMINANCE * Math.abs(dy)) return;
      onSwipe(dx < 0 ? "left" : "right");
    },
  };
}

/** Listen for swipes on `el`. Listeners are passive so scrolling is never blocked. */
export function attachSwipe(el: GestureTarget, onSwipe: (dir: SwipeDirection) => void, deps: SwipeDeps): void {
  const g = createSwipe(onSwipe, deps);
  el.addEventListener("touchstart", (ev) => g.touchStart(ev), { passive: true });
  el.addEventListener("touchmove", (ev) => g.touchMove(ev), { passive: true });
  el.addEventListener("touchend", (ev) => g.touchEnd(ev), { passive: true });
  el.addEventListener("touchcancel", g.cancel, { passive: true });
}
