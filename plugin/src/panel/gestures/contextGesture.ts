/** A screen position for a context menu. */
export type Pos = { x: number; y: number };

/** The slice of an element the gesture needs (an HTMLElement satisfies it). */
export interface GestureTarget {
  isConnected: boolean;
  addClass(...classes: string[]): void;
  removeClass(...classes: string[]): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  addEventListener(type: string, listener: (ev: any) => void, options?: { passive?: boolean }): void;
  removeEventListener?(type: string, listener: (ev: any) => void): void;
}

/** What a row hands the long-press so that, once armed, moving the finger drags the row (touch drag). */
export interface DragHook {
  /** The hold armed (true) or ended without a drag (false): lock the nav's native scroll meanwhile. */
  hold?(on: boolean): void;
  /** The finger moved after the hold: start dragging at this point. False refuses (the press just ends). */
  begin(x: number, y: number): boolean;
  move(x: number, y: number): void;
  /** The finger lifted: drop. */
  end(): void;
  /** Aborted (second finger, touchcancel, redraw): clean up without dropping. */
  cancel(): void;
}

export interface GestureDeps {
  /** When the list last scrolled (ms); a long-press that starts during a scroll is ignored. */
  lastScroll: () => number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
  /** Touch drag: when set, hold-then-move drags instead of cancelling the press. */
  drag?: DragHook;
  /**
   * A touch device (phone, tablet): a hold never opens a menu, neither on lift nor via the native
   * `contextmenu` event (Android sends one while the finger is still down). Hold arms; moving drags.
   */
  mobile?: boolean;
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
/** Mark a touch as owned by something inside a row (its "more" button), so no row or panel gesture arms. */
export function claimTouch(ev: object): void {
  handledTouches.add(ev);
}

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
  private dragging = false;
  private listening = false;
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
    if (this.dragging) this.deps.drag?.cancel();
    this.dragging = false;
    if (this.listening) this.el.removeEventListener?.("touchmove", this.liveMove);
    this.listening = false;
    if (this.armed) {
      armedCount--;
      this.deps.drag?.hold?.(false);
    }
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
    this.deps.drag?.hold?.(true);
  }

  /**
   * Every move of a touch that began on this row. The listener is non-passive from touchstart
   * (iOS Safari and Android Chrome ignore preventDefault from one added mid-gesture), but it only
   * prevents the scroll once the press is armed. Before the hold, travel cancels the press.
   */
  private liveMove = (ev: any): void => {
    const t = ev.touches[0];
    if (ev.touches.length !== 1 || !t) return this.cancel();
    const far = Math.hypot(t.clientX - this.startX, t.clientY - this.startY) > MOVE_TOLERANCE_PX;
    if (!this.armed) return far ? this.cancel() : undefined;
    if (ev.cancelable !== false) ev.preventDefault(); // armed: no scrolling, no drawer swipe
    if (this.dragging) return this.deps.drag?.move(t.clientX, t.clientY);
    if (!far) return;
    if (this.deps.drag?.begin(t.clientX, t.clientY)) this.dragging = true;
    else this.cancel();
  };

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
    if (this.deps.mobile) return; // a touch device: no menu from a hold (see GestureDeps.mobile)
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
    this.listenForDrag();
  }

  private listenForDrag(): void {
    if (!this.deps.drag) return;
    this.listening = true;
    this.el.addEventListener("touchmove", this.liveMove, { passive: false });
  }

  touchMove(ev: any): void {
    if (this.listening) return; // armed for a drag: liveMove owns the moves
    const t = ev.touches[0];
    if (t && Math.hypot(t.clientX - this.startX, t.clientY - this.startY) > MOVE_TOLERANCE_PX) this.cancel();
  }

  /** A drag ends: drop (unless a finger is still down), swallow the click, keep the back swipe quiet. */
  private endDrag(ev: any): void {
    const hook = this.deps.drag;
    ev.preventDefault();
    lastFired = this.now();
    this.dragging = false; // so cancel() doesn't also cancel the drop
    if (ev.touches.length) hook?.cancel();
    else hook?.end();
    this.cancel();
  }

  touchEnd(ev: any): void {
    this.lastTouch = this.now();
    if (this.dragging) return this.endDrag(ev);
    const held = this.armed && this.el.isConnected;
    if (held) ev.preventDefault(); // swallow the click that would follow the long-press
    if (held && this.deps.mobile) lastFired = this.now(); // quiet cancel: keep the back swipe quiet
    this.cancel();
    if (held && !this.deps.mobile) this.fire({ x: this.startX, y: this.startY });
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Right-click opens a menu; so does a long-press on a touch screen that is not `deps.mobile`
 * (hold 500 ms, the row highlights, the menu opens on lift). On a phone or tablet (`deps.mobile`)
 * a hold opens nothing: it arms the press, and with `deps.drag` moving the finger then drags the
 * row (lifting drops it); lifting without moving just ends the press, with no click.
 */
export function attachContext(el: GestureTarget, open: (pos: Pos) => void, deps: GestureDeps): void {
  const g = new ContextGesture(el, open, deps);
  el.addEventListener("contextmenu", (ev) => g.contextMenu(ev));
  el.addEventListener("touchstart", (ev) => g.touchStart(ev), { passive: true });
  el.addEventListener("touchmove", (ev) => g.touchMove(ev), { passive: true });
  el.addEventListener("touchend", (ev) => g.touchEnd(ev));
  el.addEventListener("touchcancel", g.cancel);
}
