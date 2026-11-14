import type { TFile } from "obsidian";
import { applyEdit, linkTo, pickTarget } from "./actions";
import type { LoadedBook } from "./books";
import type { Pos } from "./contextGesture";
import {
  addEntry,
  insertPart,
  insertSeparator,
  placeEntry,
  moveSeparatorDown,
  moveSeparatorUp,
  removeStructural,
} from "./edits";
import { promptThenRun, type MenuHost, type Run } from "./menuHost";
import { buildMenu, item, showAt, type MenuEntry } from "./menuSpec";
import { optionMenuEntries } from "./optionsMenu";
import { MANIFEST_NAME, pageTitle } from "./vaultIndex";
import { entryMenuEntries } from "./entryMenu";
import type { EntryRow, StructuralRow } from "./rowRenderer";

const addAtEndEntries = (host: MenuHost, loaded: LoadedBook): MenuEntry[] => [
  { title: "Add entry at end…", icon: "plus", onClick: () => void host.addAtEnd(loaded, "entry") },
  { title: "Add part at end…", icon: "heading", onClick: () => void host.addAtEnd(loaded, "part") },
];

/** The gear menu. Every choice is written to this book's SYLLABUS.md frontmatter. */
export function openOptionsMenu(host: MenuHost, ev: MouseEvent): void {
  const loaded = host.currentBook();
  if (!loaded) return;
  const { manifest, book } = loaded;
  const o = book.options;
  const set = (values: Record<string, string | number | boolean>) => () =>
    void host.setOption(manifest, values);
  const entries: MenuEntry[] = [
    ...optionMenuEntries(o, set),
    "separator",
    ...addAtEndEntries(host, loaded),
    "separator",
    { title: `Open ${MANIFEST_NAME}`, icon: "file-text", onClick: () => void host.openFile(manifest) },
  ];
  buildMenu(entries).showAtMouseEvent(ev);
}

/** Right-click on empty space: add to the end of the book. */
export function openBookMenu(host: MenuHost, pos: Pos): void {
  const loaded = host.writable();
  if (!loaded) return;
  showAt(addAtEndEntries(host, loaded), pos);
}

export async function openEntryMenu(host: MenuHost, row: EntryRow, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const { manifest, root } = loaded;
  const text = await host.app.vault.read(manifest);
  const line = row.line;
  const exp = { type: "entry" as const, title: row.title, raw: text.split(/\r?\n/)[row.line] };
  const run: Run = (fn) => void applyEdit(host.app, manifest, line, exp, fn).then(() => host.refreshSoon());
  showAt(entryMenuEntries({ host, row, manifest, root, text, line, run }), pos);
}

function structuralEntries(
  host: MenuHost,
  row: StructuralRow,
  text: string,
  run: Run,
): MenuEntry[] {
  const line = row.line;
  const addHere: MenuEntry[] =
    row.kind === "part"
      ? [
          {
            title: "Add entry here…",
            icon: "plus",
            onClick: () =>
              promptThenRun(host.app, run, `New entry in "${row.title}"`, (v) => (t) =>
                addEntry(t, v, line, "child"),
              ),
          },
        ]
      : [];
  const moves: MenuEntry[] =
    row.kind === "separator"
      ? [
          item("Move up", "arrow-up", !!moveSeparatorUp(text, line), () => run((t) => moveSeparatorUp(t, line))),
          item("Move down", "arrow-down", !!moveSeparatorDown(text, line), () =>
            run((t) => moveSeparatorDown(t, line)),
          ),
          "separator",
        ]
      : [];
  return [
    ...moves,
    ...addHere,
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
  showAt(structuralEntries(host, row, text, run), pos);
}

export async function openUnsortedMenu(host: MenuHost, file: TFile, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const { manifest, book } = loaded;
  const text = await host.app.vault.read(manifest);
  const title = pageTitle(host.app, file); // the entry shows the page's title, not its file name
  const placeUnder = () => {
    void pickTarget(host.app, book, text).then(async (target) => {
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

