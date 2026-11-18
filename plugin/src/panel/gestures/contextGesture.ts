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

/** One element's long-press / right-click state. Handlers are each a few lines. */
class ContextGesture implements Gesture {
  private now: () => number;
  private setTimer: (fn: () => void, ms: number) => number;
  private clearTimer: (id: number) => void;
  private timer: number | undefined;
  private startX = 0;
  private startY = 0;
  private armed = false;
  private lastOpen = 0;
  private lastTouch = 0;

  constructor(
    private el: GestureTarget,
    private open: (pos: Pos) => void,
    private deps: GestureDeps,
  ) {
    this.now = deps.now ?? (() => Date.now());
    this.setTimer = deps.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((id) => window.clearTimeout(id));
  }

  cancel = (): void => {
    if (this.timer !== undefined) this.clearTimer(this.timer);
    this.timer = undefined;
    if (this.armed) armedCount--;
    this.armed = false;
    this.el.removeClass("is-pressing");
  };

  private fire(pos: Pos): void {
    this.lastOpen = lastFired = this.now();
    this.open(pos);
  }

  private arm(pressedAt: number): void {
    this.timer = undefined;
    // Skip if the row was re-rendered away, or the list is still scrolling.
    if (!this.el.isConnected || this.deps.lastScroll() > pressedAt - SCROLL_GRACE_MS) return;
    this.armed = true;
    armedCount++;
    this.el.addClass("is-pressing");
  }

  /** Android also sends `contextmenu` for a long press; true when our own touch handling owns it. */
  private duplicatesTouch(): boolean {
    if (this.now() - this.lastTouch >= ANDROID_TOUCH_WINDOW_MS) return false;
    if (this.now() - this.lastOpen < ANDROID_DUP_WINDOW_MS || this.armed) return true;
    this.cancel();
    this.lastOpen = this.now();
    return false;
  }

  contextMenu(ev: any): void {
    ev.preventDefault();
    ev.stopPropagation();
    // A mouse right-click is never ignored.
    if (!this.duplicatesTouch()) this.fire({ x: ev.clientX, y: ev.clientY });
  }

  touchStart(ev: any): void {
    // A row's long-press must not also arm the panel behind it. A flag, not
    // stopPropagation, so Obsidian's own gestures (drawer swipes) still see the touch.
    if (handledTouches.has(ev)) return;
    handledTouches.add(ev);
    this.lastTouch = this.now();
    this.cancel();
    if (ev.touches.length !== 1) return;
    const t = ev.touches[0];
    this.startX = t.clientX;
    this.startY = t.clientY;
    const pressedAt = this.now();
    this.timer = this.setTimer(() => this.arm(pressedAt), HOLD_MS);
  }

  touchMove(ev: any): void {
    const t = ev.touches[0];
    if (t && Math.hypot(t.clientX - this.startX, t.clientY - this.startY) > MOVE_TOLERANCE_PX) this.cancel();
  }

  touchEnd(ev: any): void {
    this.lastTouch = this.now();
    const fires = this.armed && this.el.isConnected;
    if (fires) ev.preventDefault(); // swallow the click that would follow the long-press
    this.cancel();
    if (fires) this.fire({ x: this.startX, y: this.startY });
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Right-click (desktop) or long-press (touch) opens a menu. iOS doesn't fire `contextmenu`
 * for a long press, so touch is handled directly: hold 500 ms without moving, the row
 * highlights, and the menu opens when the finger lifts (opening it under a finger that is
 * still down risks the release dismissing it).
 */
export function attachContext(el: GestureTarget, open: (pos: Pos) => void, deps: GestureDeps): void {
  const g = new ContextGesture(el, open, deps);
  el.addEventListener("contextmenu", (ev) => g.contextMenu(ev));
  el.addEventListener("touchstart", (ev) => g.touchStart(ev), { passive: true });
  el.addEventListener("touchmove", (ev) => g.touchMove(ev), { passive: true });
  el.addEventListener("touchend", (ev) => g.touchEnd(ev));
  el.addEventListener("touchcancel", g.cancel);
}
