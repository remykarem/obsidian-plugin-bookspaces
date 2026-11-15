// Dispatch the events the panel listens for.
import { vi } from "vitest";
import { settle } from "./panel";

export const click = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

export function rightClick(el: Element, x = 5, y = 5): Event {
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y });
  el.dispatchEvent(ev);
  return ev;
}

/** Type into an input the way a keyboard does: set the value, fire `input`. */
export function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

/** A touch event with `touches` (empty for touchend). */
export function touch(el: Element, kind: "touchstart" | "touchmove" | "touchend", x = 0, y = 0): Event {
  const ev = new Event(kind, { bubbles: true, cancelable: true });
  const t = kind === "touchend" ? [] : [{ clientX: x, clientY: y }];
  Object.defineProperty(ev, "touches", { value: t });
  el.dispatchEvent(ev);
  return ev;
}

/** A one-finger swipe from (x0,y0) to (x1,y1) taking `ms`, ending on `el`. */
export function swipe(el: Element, [x0, y0]: [number, number], [x1, y1]: [number, number], ms = 100): void {
  touch(el, "touchstart", x0, y0);
  vi.advanceTimersByTime(ms / 2);
  touch(el, "touchmove", (x0 + x1) / 2, (y0 + y1) / 2);
  vi.advanceTimersByTime(ms / 2);
  touch(el, "touchmove", x1, y1);
  touch(el, "touchend");
}

export interface DragEv extends Event {
  dataTransfer: { data: string; setData(t: string, v: string): void; effectAllowed: string; dropEffect: string };
}

/** A drag event; `clientY` matters only where a test stubs getBoundingClientRect. */
export function drag(el: Element, kind: "dragstart" | "dragover" | "drop" | "dragend", clientY = 0): DragEv {
  const ev = new Event(kind, { bubbles: true, cancelable: true }) as DragEv;
  const dt = { data: "", setData(_t: string, v: string) { this.data = v; }, effectAllowed: "", dropEffect: "" };
  Object.defineProperty(ev, "dataTransfer", { value: dt });
  Object.defineProperty(ev, "clientY", { value: clientY });
  el.dispatchEvent(ev);
  return ev;
}

/** Give an element a size so drop zones can be computed (happy-dom reports none). */
export function sized(el: Element, top: number, height: number): void {
  (el as HTMLElement).getBoundingClientRect = () => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top }) as DOMRect;
}

/** Click and let the async work and the debounced refresh finish. */
export async function clickAndSettle(el: Element): Promise<void> {
  click(el);
  await settle();
}
