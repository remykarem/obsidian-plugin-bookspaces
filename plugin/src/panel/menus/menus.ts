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
import { bookLabel, loadedBooksNow, otherWritableBooks } from "../../vault/books";
import { ImportBookspacesModal, importChoices } from "./importBookspacesModal";
import { MANIFEST_NAME, makeDisplayTitle, unsortedTitle } from "../../vault/vaultIndex";
import { refreshTitles } from "../../titles/refreshActions";
import { noteConceptItem } from "../../concepts";
import { entryMenuEntries, type EntryMenuCtx } from "./entryMenu";
import { runEntryAction, runFor } from "./entryFlows";
import { ENTRY_ACTION_ICONS, ENTRY_ACTION_LABELS } from "./entryActions";
import { renamePartFlow } from "../../titles/renamePartFlow";
import type { EntryRow, StructuralRow } from "../rowRenderer";

const addAtEndEntries = (host: MenuHost, loaded: LoadedBook): MenuEntry[] => [
  { title: "Add stub at end…", icon: "plus", onClick: () => void host.addAtEnd(loaded, "entry") },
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

/** "Import from other Bookspaces…": a checklist of the other books, written to this book's `bookspaceImports` (the retired `bookspaceImportGlossary` is removed). */
const importBookspacesEntry = (host: MenuHost, loaded: LoadedBook): MenuEntry => ({
  title: "Import from other Bookspaces…",
  icon: "library",
  onClick: () => {
    const title = bookLabel(host.app, loaded);
    const choices = importChoices(host.app, loadedBooksNow(host.app), loaded, loaded.book.options.imports);
    new ImportBookspacesModal(host.app, title, choices, (roots) => void host.setOption(loaded.manifest, { bookspaceImports: roots, bookspaceImportGlossary: undefined })).open();
  },
});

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
    ...(writable ? ["separator" as const, importBookspacesEntry(host, writable)] : []),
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

/** The context an entry's menu items act through: edits are guarded against a stale line. */
function entryContext(host: MenuHost, loaded: LoadedBook, row: EntryRow, text: string): EntryMenuCtx {
  const { manifest, root } = loaded;
  return { host, loaded, row, manifest, root, text, line: row.line, run: runFor(host, loaded, row, text) };
}

export async function openEntryMenu(host: MenuHost, row: EntryRow, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const text = await host.app.vault.read(loaded.manifest);
  showAt(entryMenuEntries(entryContext(host, loaded, row, text)), pos);
}

const addEntryHere = (host: MenuHost, row: StructuralRow, run: Run): MenuEntry[] =>
  row.kind === "part"
    ? [
        {
          title: "Add stub here…",
          icon: "plus",
          onClick: () =>
            promptThenRun(host.app, run, `New stub in "${row.title}"`, (v) => (t) =>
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
      row.kind === "part" ? "Remove heading (keeps its pages)" : "Remove separator",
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
  const moveItem: MenuEntry[] =
    row.kind === "part"
      ? [
          item(ENTRY_ACTION_LABELS.move, ENTRY_ACTION_ICONS.move, otherWritableBooks(loadedBooksNow(host.app), loaded).length > 0, () =>
            runEntryAction({ host, loaded, row, text }, "move"),
          ),
        ]
      : [];
  showAt(structuralEntries(host, row, text, run, [...rename, ...moveItem]), pos);
}

export async function openUnsortedMenu(host: MenuHost, file: TFile, pos: Pos): Promise<void> {
  const loaded = host.writable();
  if (!loaded) return;
  const { manifest, book } = loaded;
  const text = await host.app.vault.read(manifest);
  const title = unsortedTitle(host.app, file, loaded.root); // the entry shows the page's title (a database folder's name), not its file name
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
  const concept = noteConceptItem(host.app, file.path);
  showAt(
    [
      { title: "Place under…", icon: "corner-down-right", onClick: placeUnder },
      { title: "Open", icon: "file-text", onClick: () => void host.openFile(file) },
      ...(concept ? [{ title: concept.title, icon: concept.icon, onClick: concept.run }] : []),
    ],
    pos,
  );
}

