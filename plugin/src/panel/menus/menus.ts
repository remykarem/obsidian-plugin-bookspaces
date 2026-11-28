import type { TFile } from "obsidian";
import { applyEdit } from "../../edits/guardedWrite";
import { linkTo } from "../../bookCreation/pageCreation";
import { pickTarget } from "./dialogs";
import type { LoadedBook } from "../../vault/books";
import type { Pos } from "../gestures/contextGesture";
import {
  addEntry,
  insertPart,
  insertSeparator,
  placeEntry,
  moveSeparatorDown,
  moveSeparatorUp,
  movePartDown,
  movePartUp,
  removeStructural,
} from "../../edits/edits";
import { promptThenRun, type MenuHost, type Run } from "./menuHost";
import { buildMenu, item, showAt, type MenuEntry } from "./menuSpec";
import { expandCollapseEntries, optionMenuEntries } from "./optionsMenu";
import { DEFAULT_OPTIONS } from "../../core/options";
import { MANIFEST_NAME, makeDisplayTitle, pageTitle } from "../../vault/vaultIndex";
import { refreshTitles } from "../../titles/refreshActions";
import { entryMenuEntries, type EntryMenuCtx } from "./entryMenu";
import { renamePartFlow } from "../../titles/renamePartFlow";
import type { EntryRow, StructuralRow } from "../rowRenderer";

const addAtEndEntries = (host: MenuHost, loaded: LoadedBook): MenuEntry[] => [
  { title: "Add entry at end…", icon: "plus", onClick: () => void host.addAtEnd(loaded, "entry") },
  { title: "Add part at end…", icon: "heading", onClick: () => void host.addAtEnd(loaded, "part") },
];

const refreshEntry = (host: MenuHost, loaded: LoadedBook): MenuEntry => ({
  title: "Refresh titles from pages",
  icon: "refresh-cw",
  onClick: () => void refreshTitles(host.app, loaded.manifest, "interactive").then(() => host.refreshSoon()),
});

const resetProgressEntries = (host: MenuHost): MenuEntry[] =>
  host.showProgress() && host.hasProgress()
    ? [
        {
          title: "Mark bookspace as unread",
          icon: "rotate-ccw",
          onClick: () => void host.resetProgress(),
        },
      ]
    : [];

const withRule = (es: MenuEntry[]): MenuEntry[] => (es.length ? ["separator", ...es] : []);

/** The gear menu. Every choice is written to this book's BOOKSPACE.md frontmatter. */
export function openOptionsMenu(host: MenuHost, ev: MouseEvent): void {
  const loaded = host.currentBook();
  if (!loaded) return;
  const { manifest, book } = loaded;
  const o = book.options;
  const set = (values: Record<string, string | number | boolean>) => () =>
    void host.setOption(manifest, values);
  const writable = host.writable();
  const entries: MenuEntry[] = [
    ...optionMenuEntries(o, set),
    ...withRule(expandCollapseEntries(o, (t) => host.setAll(t))),
    "separator",
    ...addAtEndEntries(host, loaded),
    ...(writable ? [refreshEntry(host, writable)] : []),
    ...resetProgressEntries(host),
    "separator",
    { title: `Open ${MANIFEST_NAME}`, icon: "file-text", onClick: () => void host.openFile(manifest) },
  ];
  buildMenu(entries).showAtMouseEvent(ev);
}

/** Right-click on empty space: add to the end of the book. */
export function openBookMenu(host: MenuHost, pos: Pos): void {
  const all = expandCollapseEntries(host.currentBook()?.book.options ?? DEFAULT_OPTIONS, (t) => host.setAll(t));
  const loaded = host.writable();
  const add = loaded ? [...addAtEndEntries(host, loaded), refreshEntry(host, loaded)] : [];
  const sep: MenuEntry[] = add.length && all.length ? ["separator"] : [];
  if (add.length || all.length) showAt([...add, ...sep, ...all], pos);
}

/** The context an entry's menu items (and the toolbar) act through: edits are guarded against a stale line. */
function entryContext(host: MenuHost, loaded: LoadedBook, row: EntryRow, text: string): EntryMenuCtx {
  const { manifest, root } = loaded;
  const line = row.line;
  const exp = { type: "entry" as const, title: row.title, raw: text.split(/\r?\n/)[line] };
  const run: Run = (fn) => void applyEdit(host.app, manifest, line, exp, fn).then(() => host.refreshSoon());
  return { host, row, manifest, root, text, line, run };
}

export async function openEntryMenu(host: MenuHost, row: EntryRow, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const text = await host.app.vault.read(loaded.manifest);
  showAt(entryMenuEntries(entryContext(host, loaded, row, text)), pos);
}

/** Do what the entry menu's item with this label does (the toolbar's buttons use this). */
export function runEntryMenuItem(host: MenuHost, loaded: LoadedBook, row: EntryRow, text: string, label: string): void {
  const hit = entryMenuEntries(entryContext(host, loaded, row, text)).find((e) => e !== "separator" && e.title === label);
  if (hit && hit !== "separator" && hit.enabled !== false) hit.onClick();
}

const addEntryHere = (host: MenuHost, row: StructuralRow, run: Run): MenuEntry[] =>
  row.kind === "part"
    ? [
        {
          title: "Add entry here…",
          icon: "plus",
          onClick: () =>
            promptThenRun(host.app, run, `New entry in "${row.title}"`, (v) => (t) =>
              addEntry(t, v, row.line, "child"),
            ),
        },
      ]
    : [];

function moveEntries(row: StructuralRow, text: string, run: Run): MenuEntry[] {
  const line = row.line;
  const [up, down] = row.kind === "part" ? [movePartUp, movePartDown] : [moveSeparatorUp, moveSeparatorDown];
  return [
    item("Move up", "arrow-up", !!up(text, line), () => run((t) => up(t, line))),
    item("Move down", "arrow-down", !!down(text, line), () => run((t) => down(t, line))),
    "separator",
  ];
}

function structuralEntries(host: MenuHost, row: StructuralRow, text: string, run: Run, rename: MenuEntry[]): MenuEntry[] {
  const line = row.line;
  return [
    ...rename,
    ...moveEntries(row, text, run),
    ...addEntryHere(host, row, run),
    item("Insert separator above", "minus", !!insertSeparator(text, line), () =>
      run((t) => insertSeparator(t, line)),
    ),
    item("Insert part above…", "heading", !!insertPart(text, "x", line), () =>
      promptThenRun(host.app, run, "New part", (v) => (t) => insertPart(t, v, line)),
    ),
    "separator",
    item(
      row.kind === "part" ? "Remove heading (keeps its entries)" : "Remove separator",
      "trash",
      true,
      () => run((t) => removeStructural(t, line)),
      true,
    ),
  ];
}

export async function openStructuralMenu(host: MenuHost, row: StructuralRow, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const { manifest } = loaded;
  const text = await host.app.vault.read(manifest);
  const line = row.line;
  const raw = text.split(/\r?\n/)[row.line];
  const exp =
    row.kind === "part"
      ? { type: "part" as const, title: row.title, raw }
      : { type: "separator" as const, raw };
  const run: Run = (fn) => void applyEdit(host.app, manifest, line, exp, fn).then(() => host.refreshSoon());
  const rename: MenuEntry[] =
    row.kind === "part"
      ? [{ title: "Rename part…", icon: "pencil", onClick: () => void renamePartFlow(host, row, loaded, raw) }]
      : [];
  showAt(structuralEntries(host, row, text, run, rename), pos);
}

export async function openUnsortedMenu(host: MenuHost, file: TFile, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const { manifest, book } = loaded;
  const text = await host.app.vault.read(manifest);
  const title = pageTitle(host.app, file); // the entry shows the page's title, not its file name
  const placeUnder = () => {
    void pickTarget(host.app, book, text, undefined, makeDisplayTitle(host.app, manifest)).then(async (target) => {
      if (!target) return;
      const expect = target.line === null ? null : { type: target.type!, title: target.title, raw: target.raw };
      await applyEdit(host.app, manifest, target.line, expect, (t) =>
        placeEntry(t, linkTo(host.app, file, manifest, title), title, target.line, "last"),
      );
      host.refreshSoon();
    });
  };
  showAt(
    [
      { title: "Place under…", icon: "corner-down-right", onClick: placeUnder },
      { title: "Open", icon: "file-text", onClick: () => void host.openFile(file) },
    ],
    pos,
  );
}

