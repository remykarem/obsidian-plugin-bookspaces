import type { App, TFile } from "obsidian";
import { promptText } from "../../edits/actions";
import type { LoadedBook } from "../../vault/books";
import type { EditResult } from "../../edits/edits";
import type { EntryRow } from "../rowRenderer";

/** What the menus need from the view. */
export interface MenuHost {
  app: App;
  currentBook(): LoadedBook | undefined;
  writable(): LoadedBook | null;
  refreshSoon(): void;
  /** Per-device: expand or collapse every part and parent entry of the current book. */
  setAll(target: "expanded" | "collapsed"): void;
  /** A part was renamed: its saved collapse flip moves to the new key. */
  renamedPart(oldKey: string, newKey: string): void;
  openFile(file: TFile): Promise<void>;
  activateEntry(row: EntryRow, manifest: TFile): void;
  addAtEnd(loaded: LoadedBook, what: "entry" | "part"): Promise<void>;
  setOption(manifest: TFile, values: Record<string, string | number | boolean>): Promise<void>;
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

