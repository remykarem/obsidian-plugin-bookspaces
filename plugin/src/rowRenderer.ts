import { setIcon, type App, type TFile } from "obsidian";
import { attachContext, type Pos } from "./contextGesture";
import type { Row } from "./model";
import { MANIFEST_NAME, pageTitle } from "./vaultIndex";

export type EntryRow = Extract<Row, { kind: "entry" }>;
export type StructuralRow = Extract<Row, { kind: "part" | "separator" }>;

/** What the row builders need from the view. */
export interface RowHost {
  app: App;
  collapsible: boolean;
  lastScroll(): number;
  toggle(key: string): void;
  activateEntry(row: EntryRow, manifest: TFile): void;
  openFile(file: TFile): Promise<void>;
  openEntryMenu(row: EntryRow, pos: Pos): Promise<void>;
  openStructuralMenu(row: StructuralRow, pos: Pos): Promise<void>;
  openUnsortedMenu(file: TFile, pos: Pos): Promise<void>;
}

const chevronIcon = (collapsed: boolean) => (collapsed ? "chevron-right" : "chevron-down");

function renderSeparator(parent: HTMLElement, row: StructuralRow, host: RowHost): HTMLElement {
  const sep = parent.createDiv({ cls: "syllabus-sep" });
  attachContext(sep, (pos) => void host.openStructuralMenu(row, pos), { lastScroll: () => host.lastScroll() });
  return sep;
}

function renderPart(parent: HTMLElement, row: Extract<Row, { kind: "part" }>, host: RowHost): HTMLElement {
  const el = parent.createDiv({ cls: "syllabus-part" });
  if (host.collapsible) {
    const chev = el.createSpan({ cls: "syllabus-chevron" });
    setIcon(chev, chevronIcon(row.collapsed));
    el.addEventListener("click", () => host.toggle(row.key));
  } else {
    el.addClass("is-static");
  }
  if (row.number) el.createSpan({ cls: "syllabus-number", text: row.number });
  el.createSpan({ cls: "syllabus-part-title", text: row.title });
  attachContext(el, (pos) => void host.openStructuralMenu(row, pos), { lastScroll: () => host.lastScroll() });
  return el;
}

function renderEntryChevron(el: HTMLElement, row: EntryRow, host: RowHost): void {
  const chev = el.createSpan({ cls: "syllabus-chevron" });
  if (!(row.hasChildren && host.collapsible)) return;
  setIcon(chev, chevronIcon(row.collapsed));
  chev.addEventListener("click", (ev) => {
    ev.stopPropagation();
    host.toggle(row.key);
  });
}

function renderEntry(parent: HTMLElement, row: EntryRow, manifest: TFile, host: RowHost): HTMLElement {
  const el = parent.createDiv({ cls: "syllabus-entry" });
  el.style.setProperty("--syllabus-depth", String(row.depth));
  if (row.stub) el.addClass("is-stub", `is-stub-${row.stub}`);
  if (row.active) el.addClass("is-active");

  renderEntryChevron(el, row, host);
  if (row.number) el.createSpan({ cls: "syllabus-number", text: row.number });
  el.createSpan({ cls: "syllabus-entry-title", text: row.title });
  if (row.stub === "missing") {
    const warn = el.createSpan({ cls: "syllabus-warn" });
    setIcon(warn, "alert-triangle");
    warn.setAttr("title", "The linked page doesn't exist");
  }

  attachContext(el, (pos) => void host.openEntryMenu(row, pos), { lastScroll: () => host.lastScroll() });
  el.addEventListener("click", () => host.activateEntry(row, manifest));
  return el;
}

export function renderRow(parent: HTMLElement, row: Row, manifest: TFile, host: RowHost): HTMLElement {
  if (row.kind === "separator") return renderSeparator(parent, row, host);
  if (row.kind === "part") return renderPart(parent, row, host);
  return renderEntry(parent, row, manifest, host);
}

export function renderUnsorted(
  body: HTMLElement,
  files: TFile[],
  active: TFile | null,
  host: RowHost,
): void {
  const wrap = body.createDiv({ cls: "syllabus-unsorted" });
  wrap.createDiv({ cls: "syllabus-sep" });
  const head = wrap.createDiv({ cls: "syllabus-part" });
  head.createSpan({ cls: "syllabus-part-title", text: `Unsorted (${files.length})` });
  head.setAttr("title", `Pages in this book's folder that ${MANIFEST_NAME} doesn't list`);
  for (const f of files) {
    const el = wrap.createDiv({ cls: "syllabus-entry is-unsorted" });
    el.style.setProperty("--syllabus-depth", "0");
    if (active && f.path === active.path) el.addClass("is-active");
    el.createSpan({ cls: "syllabus-chevron" });
    el.createSpan({ cls: "syllabus-entry-title", text: pageTitle(host.app, f) });
    attachContext(el, (pos) => void host.openUnsortedMenu(f, pos), { lastScroll: () => host.lastScroll() });
    el.addEventListener("click", () => void host.openFile(f));
  }
}
