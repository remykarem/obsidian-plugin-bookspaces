import type { Ghost, TouchDragDeps } from "./touchDrag";

const GHOST_OFFSET = { x: 14, y: -20 }; // up and right of the fingertip, so the finger doesn't hide it

/** The floating label that follows the finger. It lives on document.body so no drawer clips or moves it. */
function createGhost(text: string): Ghost {
  const el = document.body.createDiv({ cls: "bookspaces-drag-ghost", text });
  return {
    move: (x, y) => el.style.setProperty("transform", `translate(${x + GHOST_OFFSET.x}px, ${y + GHOST_OFFSET.y}px)`),
    remove: () => el.remove(),
  };
}

/** Toggle the lock class. It only changes overflow, so scrollTop is untouched. */
export function setScrollLock(els: { toggleClass(c: string, on: boolean): void }[], on: boolean): void {
  for (const el of els) el.toggleClass("is-drag-locked", on);
}

/** The real-DOM side of TouchDrag; `body` is the scrolling list, `root` the view around it. */
export function domTouchDeps(body: HTMLElement, root: HTMLElement | null, onUnlock: () => void): TouchDragDeps {
  return {
    now: () => Date.now(),
    lock: (on) => {
      setScrollLock(root ? [body, root] : [body], on);
      if (!on) onUnlock();
    },
    body,
    elementFromPoint: (x, y) => document.elementFromPoint(x, y),
    scrollBy: (dy) => void (body.scrollTop += dy),
    createGhost,
    requestFrame: (fn) => window.requestAnimationFrame(fn),
    cancelFrame: (id) => window.cancelAnimationFrame(id),
    vibrate: () => void (navigator as { vibrate?: (ms: number) => boolean }).vibrate?.(10),
  };
}
