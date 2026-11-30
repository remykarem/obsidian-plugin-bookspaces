import { Notice, Platform, setIcon, type App, type TFile } from "obsidian";
import { attachContext, type Pos } from "./gestures/contextGesture";
import { attachDragSource, attachDropTarget, type DragState, type DropInfo, type DragSource, type Zone } from "./gestures/dragDrop";
import type { Row } from "../core/model";
import { fileBadge } from "../core/databaseFolders";
import { MANIFEST_NAME } from "../vault/vaultIndex";

export type EntryRow = Extract<Row, { kind: "entry" }>;
export type StructuralRow = Extract<Row, { kind: "part" | "separator" }>;

/** Drag and drop, present only where it is available (desktop, writable book, no filter). */
export interface DragApi {
  state: DragState;
  /** The exact text of a source line as drawn, so a stale drop is refused. */
  rawAt(line: number): string | undefined;
  onDrop(source: DragSource, zone: Zone, target: DropInfo): void;
}

/** What the row builders need from the view. */
export interface RowHost {
  /** null when drag and drop is off. */
  drag: DragApi | null;
  app: App;
  collapsible: boolean;
  lastScroll(): number;
  /** Whether the page at this vault path counts as read in the book on show. */
  /** Whether the book on show displays reading progress; when false, no dot and no slot. */
  showProgress(): boolean;
  isRead(path: string): boolean;
  toggle(key: string): void;
  activateEntry(row: EntryRow, manifest: TFile): void;
  openFile(file: TFile): Promise<void>;
  openEntryMenu(row: EntryRow, pos: Pos): Promise<void>;
  openStructuralMenu(row: StructuralRow, pos: Pos): Promise<void>;
  openUnsortedMenu(file: TFile, pos: Pos): Promise<void>;
}

const chevronIcon = (collapsed: boolean) => (collapsed ? "chevron-right" : "chevron-down");

function renderSeparator(parent: HTMLElement, row: StructuralRow, host: RowHost): HTMLElement {
  const sep = parent.createDiv({ cls: "bookspaces-sep" });
  if (host.drag) {
    const source: DragSource = { kind: "separator", line: row.line, raw: host.drag.rawAt(row.line) };
    attachDragSource(sep, source, new Set(), host.drag.state);
  }
  attachContext(sep, (pos) => void host.openStructuralMenu(row, pos), { lastScroll: () => host.lastScroll() });
  return sep;
}

function renderPart(parent: HTMLElement, row: Extract<Row, { kind: "part" }>, host: RowHost): HTMLElement {
  const el = parent.createDiv({ cls: "bookspaces-part" });
  if (host.collapsible) {
    const chev = el.createSpan({ cls: "bookspaces-chevron" });
    setIcon(chev, chevronIcon(row.collapsed));
    el.addEventListener("click", () => host.toggle(row.key));
  } else {
    el.addClass("is-static");
  }
  if (row.number) el.createSpan({ cls: "bookspaces-number", text: row.number });
  el.createSpan({ cls: "bookspaces-part-title", text: row.title });
  attachContext(el, (pos) => void host.openStructuralMenu(row, pos), { lastScroll: () => host.lastScroll() });
  if (host.drag) {
    const raw = host.drag.rawAt(row.line);
    const info: DropInfo = { kind: "part", line: row.line, title: row.title, raw };
    attachDragSource(el, { kind: "part", line: row.line, title: row.title, raw }, new Set([row.line]), host.drag.state);
    attachDropTarget(el, info, { state: host.drag.state, onDrop: host.drag.onDrop });
  }
  return el;
}

function renderEntryChevron(el: HTMLElement, row: EntryRow, host: RowHost): void {
  const chev = el.createSpan({ cls: "bookspaces-chevron" });
  if (!(row.hasChildren && host.collapsible)) return;
  setIcon(chev, chevronIcon(row.collapsed));
  chev.addEventListener("click", (ev) => {
    ev.stopPropagation();
    host.toggle(row.key);
  });
}

/** Make an entry row draggable, and a drop target. `blocked`: lines it must not be dropped onto. */
function attachEntryDrag(el: HTMLElement, row: EntryRow, blocked: Set<number>, drag: DragApi): void {
  const raw = drag.rawAt(row.line);
  attachDragSource(el, { kind: "entry", line: row.line, title: row.title, label: row.label, raw }, blocked, drag.state);
  const info: DropInfo = { kind: "entry", line: row.line, title: row.title, raw, depth: row.depth };
  attachDropTarget(el, info, { state: drag.state, onDrop: drag.onDrop });
}

/** A fixed-width slot (so titles line up), holding a dot only for a real, existing page. */
function renderDot(el: HTMLElement, row: EntryRow, host: RowHost): void {
  if (!host.showProgress()) return;
  const slot = el.createSpan({ cls: "bookspaces-dot-slot" });
  if (!row.path || row.ext) return; // other file types keep the empty slot so titles line up
  const read = host.isRead(row.path);
  const label = read ? "Read" : "Unread";
  const dot = slot.createSpan({ cls: "bookspaces-dot" });
  dot.toggleClass("is-read", read);
  dot.setAttr("role", "img");
  dot.setAttr("aria-label", label);
  dot.setAttr("title", label);
}

/** The small file-type pill ("BASE", "PDF"...) after the title of a row that is not a Markdown page. */
function renderBadge(el: HTMLElement, ext: string): void {
  const { text, label } = fileBadge(ext);
  const badge = el.createSpan({ cls: "bookspaces-badge", text });
  badge.setAttr("aria-label", label);
  badge.setAttr("title", label);
}

/**
 * Info (not a warning): the manifest lists this page and also its database. On a phone a tap on
 * the icon shows the note (there is no hover) instead of opening the page.
 */
function renderCovered(el: HTMLElement, baseTitle: string): void {
  const text = `Also in the ${baseTitle} database`;
  const info = el.createSpan({ cls: "bookspaces-info" });
  setIcon(info, "info");
  info.setAttr("role", "img");
  info.setAttr("aria-label", text);
  info.setAttr("title", text);
  info.addEventListener("click", (e) => {
    if (!Platform.isMobile) return;
    e.stopPropagation();
    new Notice(text);
  });
}

function renderEntry(
  parent: HTMLElement,
  row: EntryRow,
  manifest: TFile,
  host: RowHost,
  blocked: Set<number>,
): HTMLElement {
  const el = parent.createDiv({ cls: "bookspaces-entry" });
  el.style.setProperty("--bookspaces-depth", String(row.depth));
  if (row.stub) el.addClass("is-stub", `is-stub-${row.stub}`);
  if (row.active) el.addClass("is-active");

  renderEntryChevron(el, row, host);
  renderDot(el, row, host);
  if (row.number) el.createSpan({ cls: "bookspaces-number", text: row.number });
  el.createSpan({ cls: "bookspaces-entry-title", text: row.label });
  if (row.stub === "missing") {
    const warn = el.createSpan({ cls: "bookspaces-warn" });
    setIcon(warn, "alert-triangle");
    warn.setAttr("title", "The linked page doesn't exist");
  }
  if (row.coveredBy) renderCovered(el, row.coveredBy.baseTitle);
  if (row.ext) renderBadge(el, row.ext);

  attachContext(el, (pos) => void host.openEntryMenu(row, pos), { lastScroll: () => host.lastScroll() });
  el.addEventListener("click", () => host.activateEntry(row, manifest));
  if (host.drag) attachEntryDrag(el, row, blocked, host.drag);
  return el;
}

/** `blocked` (entries only): this row's own line and its drawn descendants. */
export function renderRow(
  parent: HTMLElement,
  row: Row,
  manifest: TFile,
  host: RowHost,
  blocked: Set<number> = new Set(),
): HTMLElement {
  if (row.kind === "separator") return renderSeparator(parent, row, host);
  if (row.kind === "part") return renderPart(parent, row, host);
  return renderEntry(parent, row, manifest, host, blocked);
}

/** One Unsorted row: a page, or a database folder (its `.base` file, titled with the folder's name). */
export interface UnsortedRow {
  file: TFile;
  title: string;
  /** extension of `file` when it is not Markdown (the row then shows a badge) */
  ext: string | null;
}

function renderUnsortedRow(wrap: HTMLElement, r: UnsortedRow, active: TFile | null, host: RowHost): void {
  const el = wrap.createDiv({ cls: "bookspaces-entry is-unsorted" });
  el.style.setProperty("--bookspaces-depth", "0");
  if (active && r.file.path === active.path) el.addClass("is-active");
  el.createSpan({ cls: "bookspaces-chevron" });
  el.createSpan({ cls: "bookspaces-entry-title", text: r.title });
  if (r.ext) renderBadge(el, r.ext);
  attachContext(el, (pos) => void host.openUnsortedMenu(r.file, pos), { lastScroll: () => host.lastScroll() });
  el.addEventListener("click", () => void host.openFile(r.file));
  if (host.drag) attachDragSource(el, { kind: "page", path: r.file.path, title: r.title }, new Set(), host.drag.state);
}

export function renderUnsorted(body: HTMLElement, rows: UnsortedRow[], active: TFile | null, host: RowHost): void {
  const wrap = body.createDiv({ cls: "bookspaces-unsorted" });
  wrap.createDiv({ cls: "bookspaces-sep" });
  const head = wrap.createDiv({ cls: "bookspaces-part" });
  head.createSpan({ cls: "bookspaces-part-title", text: `Unsorted (${rows.length})` });
  head.setAttr("title", `Pages in this book's folder that ${MANIFEST_NAME} doesn't list`);
  for (const r of rows) renderUnsortedRow(wrap, r, active, host);
}
