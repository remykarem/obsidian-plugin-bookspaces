// Desktop drag and drop for the nav. DOM wiring only: no Obsidian imports, so it can be tested
// with fake elements. What a drop DOES is decided elsewhere (edits/moveActions.ts).

import type { Row } from "../../core/model";

/** What is being dragged. */
export type DragSource =
  | { kind: "entry"; line: number; title: string; label?: string; raw?: string }
  | { kind: "page"; path: string; title: string }
  | { kind: "separator"; line: number; raw?: string }
  | { kind: "part"; line: number; title: string; raw?: string };

/** Where on a target row the pointer is. Parts only accept "child" (first entry of the part). */
export type Zone = "before" | "after" | "child";

/** A row that can receive a drop. */
export interface DropInfo {
  kind: "entry" | "part";
  line: number;
  title: string;
  raw?: string;
  /** Entries only: 0 for top-level. A separator may only land beside top-level rows. */
  depth?: number;
}

/** Shared by all rows of one render: what is being dragged and which lines it must not land on. */
export interface DragState {
  current: DragSource | null;
  /** Lines of the dragged entry and its visible descendants: dropping there would nest it in itself. */
  blocked: Set<number>;
}

export const newDragState = (): DragState => ({ current: null, blocked: new Set() });

/** Forget any drag in progress (after a drop, or when the list is redrawn and its rows are gone). */
export function resetDrag(state: DragState): void {
  state.current = null;
  state.blocked = new Set();
}

/** Top quarter of an entry row is "before", bottom quarter "after", the middle "child". */
export function dropZone(kind: "entry" | "part", y: number, top: number, height: number): Zone {
  if (kind === "part" || height <= 0) return "child";
  const f = (y - top) / height;
  if (f < 0.25) return "before";
  if (f > 0.75) return "after";
  return "child";
}

/** A separator moves between top-level rows: upper half is "before", lower half "after". */
export function separatorZone(y: number, top: number, height: number): Zone {
  return height > 0 && y - top > height / 2 ? "after" : "before";
}

/** Source line plus the lines of the rows nested under it, as drawn (rows are in document order). */
export function subtreeLines(rows: Row[], index: number): Set<number> {
  const out = new Set<number>();
  const first = rows[index];
  if (!first || first.kind !== "entry") return out;
  out.add(first.line);
  for (let i = index + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.kind !== "entry" || r.depth <= first.depth) break;
    out.add(r.line);
  }
  return out;
}

/** The bits of an element and event this module touches (real HTMLElement/DragEvent satisfy it). */
export interface DragEl {
  draggable: boolean;
  addClass(...c: string[]): void;
  removeClass(...c: string[]): void;
  getBoundingClientRect(): { top: number; height: number };
  addEventListener(type: string, fn: (ev: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** The zone a pointer at `y` means on a target row, for this kind of source (parts always mean "before"). */
export function zoneFor(source: DragSource | null, kind: "entry" | "part", y: number, top: number, height: number): Zone {
  if (source?.kind === "part") return "before"; // only "before another part" is valid
  if (source?.kind === "separator") return separatorZone(y, top, height);
  return dropZone(kind, y, top, height);
}

/** The text a drag carries and a touch ghost shows: the row's label, or "---" for a separator. */
export function sourceText(source: DragSource): string {
  return "title" in source ? (("label" in source && source.label) || source.title) : "---";
}

export const DROP_CLASSES = ["is-drop-before", "is-drop-after", "is-drop-child"];

export function clearDropClasses(el: Pick<DragEl, "removeClass">): void {
  el.removeClass(...DROP_CLASSES);
}

/** Make `el` draggable. `blocked` is the set of lines it must not be dropped onto. */
export function attachDragSource(
  el: DragEl,
  source: DragSource,
  blocked: Set<number>,
  state: DragState,
): void {
  el.draggable = true;
  el.addEventListener("dragstart", (ev) => {
    state.current = source;
    state.blocked = blocked;
    el.addClass("is-dragging");
    ev.dataTransfer?.setData("text/plain", sourceText(source)); // harmless if dropped in a note
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
  });
  el.addEventListener("dragend", () => {
    resetDrag(state);
    el.removeClass("is-dragging");
  });
}

export interface DropHooks {
  state: DragState;
  onDrop(source: DragSource, zone: Zone, target: DropInfo): void;
}

/** Whether `source` may land on `target` at all (the file operation can still refuse). */
export function canDropOn(source: DragSource | null, target: DropInfo, blocked: Set<number>): boolean {
  if (!source) return false;
  if (source.kind === "entry" && blocked.has(target.line)) return false;
  if (source.kind === "part") return target.kind === "part" && target.line !== source.line;
  if (source.kind === "separator") return target.kind === "part" || target.depth === 0;
  return true;
}

/** Make `el` a drop target, showing where the drop would land. */
export function attachDropTarget(el: DragEl, target: DropInfo, hooks: DropHooks): void {
  const zoneAt = (ev: { clientY: number }): Zone => {
    const r = el.getBoundingClientRect();
    return zoneFor(hooks.state.current, target.kind, ev.clientY, r.top, r.height);
  };
  el.addEventListener("dragover", (ev) => {
    if (!hooks.state.current) return; // not one of our drags
    // A row owns the drag even when it refuses it: stopping here keeps the panel background
    // (the end-of-book drop) from accepting a drop the row turned down.
    ev.stopPropagation();
    if (!canDropOn(hooks.state.current, target, hooks.state.blocked)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
    clearDropClasses(el);
    el.addClass(`is-drop-${zoneAt(ev)}`);
  });
  el.addEventListener("dragleave", () => clearDropClasses(el));
  el.addEventListener("drop", (ev) => {
    clearDropClasses(el);
    const source = hooks.state.current;
    if (!source) return;
    ev.stopPropagation();
    if (!canDropOn(source, target, hooks.state.blocked)) return;
    ev.preventDefault();
    hooks.onDrop(source, zoneAt(ev), target);
    resetDrag(hooks.state); // dragend can be skipped if the redraw removed the source row
  });
}

/** Drop on empty space below the list (the panel itself, not a row): becomes the last top-level entry. */
export function attachEndDrop(el: DragEl, hooks: { state: DragState; onDropEnd(source: DragSource): void }): void {
  el.addEventListener("dragover", (ev) => {
    if (!hooks.state.current || ev.target !== el) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
    el.addClass("is-drop-end");
  });
  el.addEventListener("dragleave", () => el.removeClass("is-drop-end"));
  el.addEventListener("drop", (ev) => {
    el.removeClass("is-drop-end");
    const source = hooks.state.current;
    if (!source || ev.target !== el) return;
    ev.preventDefault();
    hooks.onDropEnd(source);
    resetDrag(hooks.state);
  });
}
