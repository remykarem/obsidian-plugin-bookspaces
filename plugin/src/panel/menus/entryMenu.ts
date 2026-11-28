import type { TFile } from "obsidian";
import { createPageForMissing } from "../../bookCreation/missingPage";
import { createPageForStub, linkTo } from "../../bookCreation/pageCreation";
import { pickFile, pickTarget, type PlaceTarget } from "./dialogs";
import {
  addEntry,
  indent,
  insertPart,
  insertSeparator,
  linkEntry,
  makeStub,
  moveDown,
  moveUp,
  outdent,
  removeEntry,
  type EditResult,
} from "../../edits/edits";
import { END, moveEntryGuarded, type Placement } from "../moveActions";
import { entryBlockLines, lastEntryOfPart } from "../../edits/moveTargets";
import { parseBookspace } from "../../core/parser";
import { item, type MenuEntry } from "./menuSpec";
import { entryAction, type EntryActionId } from "./entryActions";
import { promptThenRun, type MenuHost } from "./menuHost";
import type { EntryRow } from "../rowRenderer";
import { MANIFEST_NAME, makeDisplayTitle } from "../../vault/vaultIndex";

export interface EntryMenuCtx {
  host: MenuHost;
  row: EntryRow;
  manifest: TFile;
  root: string;
  text: string;
  line: number;
  run: (fn: (t: string) => EditResult | null) => void;
}

function openSection(c: EntryMenuCtx): MenuEntry[] {
  const path = c.row.path;
  if (!path) return [];
  const open = item("Open", "file-text", true, () => c.host.activateEntry(c.row, c.manifest));
  if (!c.host.showProgress()) return [open, "separator"];
  const read = c.host.isRead(path);
  return [
    open,
    item(read ? "Mark as unread" : "Mark as read", read ? "circle" : "check-circle", true, () => c.host.setRead(path, !read)),
    "separator",
  ];
}

/**
 * Where a picked "Move to…" target means. An entry: its last child. A part: the END of that part
 * (after its last entry), matching "Place under…"; an empty part gets the entry as its first.
 */
function placementForPick(t: PlaceTarget, text: string): Placement {
  if (t.line === null) return END;
  if (t.type === "part") {
    const last = lastEntryOfPart(text, t.line);
    if (last) {
      const raw = text.split(/\r?\n/)[last.line];
      return { target: { where: "after", line: last.line }, ref: { type: "entry", title: last.title, raw } };
    }
  }
  return { target: { where: "child", line: t.line }, ref: { type: t.type!, title: t.title, raw: t.raw } };
}

/** "Move to…": pick a parent (or the end of the book) in a list. This is the move for touch screens. */
function moveTo(c: EntryMenuCtx): void {
  const { host, row, manifest, text, line } = c;
  const blocked = entryBlockLines(text, line) ?? new Set([line]);
  void pickTarget(host.app, parseBookspace(text), text, blocked, makeDisplayTitle(host.app, manifest)).then((t) => {
    if (!t) return;
    const placement = placementForPick(t, text);
    const from = { line, title: row.title, raw: text.split(/\r?\n/)[line] };
    void moveEntryGuarded(host.app, manifest, from, placement).then(() => host.refreshSoon());
  });
}

function moveSection(c: EntryMenuCtx): MenuEntry[] {
  const { text, line, run } = c;
  return [
    item("Move up", "arrow-up", !!moveUp(text, line), () => run((t) => moveUp(t, line))),
    item("Move down", "arrow-down", !!moveDown(text, line), () => run((t) => moveDown(t, line))),
    item("Indent", "indent", !!indent(text, line), () => run((t) => indent(t, line))),
    item("Outdent", "outdent", !!outdent(text, line), () => run((t) => outdent(t, line))),
    item("Move to…", "move", true, () => moveTo(c)),
  ];
}

/** Label and applicability of a shared action (also used by the toolbar). */
const act = (c: EntryMenuCtx, id: EntryActionId) => entryAction(c.row, c.text, id);

function addSection(c: EntryMenuCtx): MenuEntry[] {
  const { host, row, line, run } = c;
  return [
    item(act(c, "child").label, "corner-down-right", act(c, "child").enabled, () =>
      promptThenRun(host.app, run, `New entry under "${row.label}"`, (v) => (t) => addEntry(t, v, line, "child")),
    ),
    item(act(c, "below").label, "plus", act(c, "below").enabled, () =>
      promptThenRun(host.app, run, `New entry after "${row.label}"`, (v) => (t) =>
        addEntry(t, v, line, "sibling-after"),
      ),
    ),
  ];
}

function createPage(c: EntryMenuCtx): void {
  const { host, row, manifest, root, line, text } = c;
  const entry = { line, title: row.title };
  const made =
    row.stub === "missing"
      ? createPageForMissing(host.app, manifest, root, { ...entry, raw: text.split(/\r?\n/)[line] })
      : createPageForStub(host.app, manifest, root, entry);
  void made.then((f) => {
    host.refreshSoon();
    if (f) void host.openFile(f);
  });
}

function linkExisting(c: EntryMenuCtx): void {
  const { host, row, manifest, line, run } = c;
  const files = host.app.vault.getMarkdownFiles().filter((f) => f.name !== MANIFEST_NAME);
  void pickFile(host.app, files, "Link this entry to…").then((f) => {
    if (f) run((t) => linkEntry(t, line, linkTo(host.app, f, manifest, row.title)));
  });
}

function stubSection(c: EntryMenuCtx): MenuEntry[] {
  const { row, text, line, run } = c;
  const isStub = row.stub === "draft";
  const out: MenuEntry[] = [];
  if (isStub || row.stub === "missing") out.push(item("Create page", "file-plus", true, () => createPage(c)));
  if (isStub || row.stub === "missing") out.push(item("Link to existing page…", "link", true, () => linkExisting(c)));
  if (!isStub) out.push(item(act(c, "stub").label, "eraser", act(c, "stub").enabled, () => run((t) => makeStub(t, line))));
  return out;
}

function insertSection(c: EntryMenuCtx): MenuEntry[] {
  const { host, text, line, run } = c;
  return [
    item(act(c, "separator").label, "minus", act(c, "separator").enabled, () =>
      run((t) => insertSeparator(t, line)),
    ),
    item(act(c, "part").label, "heading", act(c, "part").enabled, () =>
      promptThenRun(host.app, run, "New part", (v) => (t) => insertPart(t, v, line)),
    ),
  ];
}

/** The right-click menu for an entry row, as a list of item descriptions. */
export function entryMenuEntries(c: EntryMenuCtx): MenuEntry[] {
  return [
    ...openSection(c),
    ...moveSection(c),
    "separator",
    ...addSection(c),
    "separator",
    ...stubSection(c),
    "separator",
    ...insertSection(c),
    "separator",
    item(act(c, "remove").label, "trash", act(c, "remove").enabled, () => c.run((t) => removeEntry(t, c.line)), true),
  ];
}
