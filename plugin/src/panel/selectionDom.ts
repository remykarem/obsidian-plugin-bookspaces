// Marking the selected row in the drawn list without redrawing it.
import type { Selection } from "./selection";

/** Rows carry their source line and kind so a tap can move the mark without a redraw. */
export function tagRow(el: HTMLElement, line: number, kind: string): void {
  el.setAttribute("data-line", String(line));
  el.setAttribute("data-kind", kind);
}

/** Mark `el` selected (class and aria-current) when it is the selected row, else clear the mark. */
export function paintRow(el: HTMLElement, sel: Selection | null): void {
  const on = !!sel && el.getAttribute("data-line") === String(sel.line) && el.getAttribute("data-kind") === sel.expect.type;
  el.toggleClass("is-selected", on);
  if (on) el.setAttribute("aria-current", "true");
  else el.removeAttribute("aria-current");
}

/** Move the mark to the selected row (or off every row). */
export function paintSelection(body: HTMLElement, sel: Selection | null): void {
  for (const el of Array.from(body.querySelectorAll<HTMLElement>("[data-line]"))) paintRow(el, sel);
}
