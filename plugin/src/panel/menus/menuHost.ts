import type { App, TFile } from "obsidian";
import { promptText } from "./dialogs";
import type { LoadedBook } from "../../vault/books";
import type { EditResult } from "../../edits/edits";
import type { EntryRow } from "../rowRenderer";
import type { Selection } from "../selection";

/** What the menus need from the view. */
export interface MenuHost {
  app: App;
  currentBook(): LoadedBook | undefined;
  writable(): LoadedBook | null;
  /** The Part, separator or stub the user selected in the nav, if any. */
  selection(): Selection | null;
  refreshSoon(): void;
  /** Per-device: expand or collapse every part and parent entry of the current book. */
  setAll(target: "expanded" | "collapsed"): void;
  /** A part was renamed: its saved collapse flip moves to the new key. */
  renamedPart(oldKey: string, newKey: string): void;
  openFile(file: TFile): Promise<void>;
  activateEntry(row: EntryRow, manifest: TFile): void;
  addAtEnd(loaded: LoadedBook, what: "entry" | "part"): Promise<void>;
  /** Reading progress of the book on show. */
  /** Whether the book on show displays reading progress (bookspaceProgress). */
  showProgress(): boolean;
  isRead(path: string): boolean;
  setRead(path: string, read: boolean): void;
  hasProgress(): boolean;
  /** Forget what was read in the book on show (after a confirm). */
  resetProgress(): Promise<void>;
  setOption(manifest: TFile, values: Record<string, string | number | boolean | string[] | undefined>): Promise<void>;
}

export type Run = (fn: (t: string) => EditResult | null) => void;

/** Ask for a title and, if given, run the edit built from it. */
export function promptThenRun(
  app: App,
  run: Run,
  title: string,
  make: (v: string) => (t: string) => EditResult | null,
): void {
  void promptText(app, title, "Title").then((v) => {
    if (v) run(make(v));
  });
}

