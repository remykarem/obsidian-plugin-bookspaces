/** A screen position for a context menu. */
export type Pos = { x: number; y: number };

/** The slice of an element the gesture needs (an HTMLElement satisfies it). */
export interface GestureTarget {
  isConnected: boolean;
  addClass(...classes: string[]): void;
  removeClass(...classes: string[]): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  addEventListener(type: string, listener: (ev: any) => void, options?: { passive?: boolean }): void;
}

export interface GestureDeps {
  /** When the list last scrolled (ms); a long-press that starts during a scroll is ignored. */
  lastScroll: () => number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

const HOLD_MS = 500;
const MOVE_TOLERANCE_PX = 10;
const SCROLL_GRACE_MS = 300;
const ANDROID_TOUCH_WINDOW_MS = 2000;
const ANDROID_DUP_WINDOW_MS = 800;

/** Touches already claimed by a row, so the panel background ignores them. */
const handledTouches = new WeakSet<object>();

// Shared with other touch gestures (the back swipe): how many long-presses are armed
// right now, and when one last opened a menu.
let armedCount = 0;
let lastFired = 0;
const FIRED_WINDOW_MS = 1000;

/** True while any long-press is armed, or one opened a menu within the last second. */
export function longPressBusy(now: number): boolean {
  return armedCount > 0 || now - lastFired < FIRED_WINDOW_MS;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Gesture {
  contextMenu(ev: any): void;
  touchStart(ev: any): void;
  touchMove(ev: any): void;
  touchEnd(ev: any): void;
  cancel(): void;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function createGesture(
  el: GestureTarget,
  open: (pos: Pos) => void,
  deps: GestureDeps,
): Gesture {
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id) => window.clearTimeout(id));
  let timer: number | undefined;
  let startX = 0;
  let startY = 0;
  let armed = false;
  let lastOpen = 0;
  let lastTouch = 0;

  const cancel = () => {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
    if (armed) armedCount--;
    armed = false;
    el.removeClass("is-pressing");
  };
  const fire = (pos: Pos) => {
    lastOpen = lastFired = now();
    open(pos);
  };
  const arm = (pressedAt: number) => {
    timer = undefined;
    // Skip if the row was re-rendered away, or the list is still scrolling.
    if (!el.isConnected || deps.lastScroll() > pressedAt - SCROLL_GRACE_MS) return;
    armed = true;
    armedCount++;
    el.addClass("is-pressing");
  };

  return {
    cancel,
    contextMenu(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      // Android sends this for a long press too. If a touch just happened, our own handling
      // owns the menu; a mouse right-click is never ignored.
      if (now() - lastTouch < ANDROID_TOUCH_WINDOW_MS) {
        if (now() - lastOpen < ANDROID_DUP_WINDOW_MS || armed) return;
        cancel();
        lastOpen = now();
      }
      fire({ x: ev.clientX, y: ev.clientY });
    },
    touchStart(ev) {
      // A row's long-press must not also arm the panel behind it. A flag, not
      // stopPropagation, so Obsidian's own gestures (drawer swipes) still see the touch.
      if (handledTouches.has(ev)) return;
      handledTouches.add(ev);
      lastTouch = now();
      cancel();
      if (ev.touches.length !== 1) return;
      const t = ev.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      const pressedAt = now();
      timer = setTimer(() => arm(pressedAt), HOLD_MS);
    },
    touchMove(ev) {
      const t = ev.touches[0];
      if (t && Math.hypot(t.clientX - startX, t.clientY - startY) > MOVE_TOLERANCE_PX) cancel();
    },
    touchEnd(ev) {
      lastTouch = now();
      if (armed && el.isConnected) {
        ev.preventDefault(); // swallow the click that would follow the long-press
        cancel();
        fire({ x: startX, y: startY });
      } else {
        cancel();
      }
    },
  };
}

/**
 * Right-click (desktop) or long-press (touch) opens a menu. iOS doesn't fire `contextmenu`
 * for a long press, so touch is handled directly: hold 500 ms without moving, the row
 * highlights, and the menu opens when the finger lifts (opening it under a finger that is
 * still down risks the release dismissing it).
 */
export function attachContext(el: GestureTarget, open: (pos: Pos) => void, deps: GestureDeps): void {
  const g = createGesture(el, open, deps);
  el.addEventListener("contextmenu", (ev) => g.contextMenu(ev));
  el.addEventListener("touchstart", (ev) => g.touchStart(ev), { passive: true });
  el.addEventListener("touchmove", (ev) => g.touchMove(ev), { passive: true });
  el.addEventListener("touchend", (ev) => g.touchEnd(ev));
  el.addEventListener("touchcancel", g.cancel);
}
