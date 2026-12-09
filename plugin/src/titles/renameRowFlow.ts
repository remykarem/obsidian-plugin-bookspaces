// Rename for the toolbar and the entry menu: a Part's heading, a stub's text, or a page's file.

import { Notice, TFile } from "obsidian";
import { sanitiseFileName } from "../bookCreation/newPage";
import { renameStub } from "../edits/edits";
import { applyEdit } from "../edits/guardedWrite";
import { promptText } from "../panel/menus/dialogs";
import type { MenuHost } from "../panel/menus/menuHost";
import { expectOf, type CurrentRow } from "../panel/selection";
import type { LoadedBook } from "../vault/books";
import { renamePartFlow } from "./renamePartFlow";

export interface RenameCtx {
  host: MenuHost;
  loaded: LoadedBook;
  row: CurrentRow | null;
  /** The manifest text the row's line belongs to. */
  text: string;
}

/** Rename the current row: a page renames its file (links follow, as in Obsidian), a stub or Part its text in BOOKSPACE.md. */
export async function renameRowFlow(c: RenameCtx): Promise<void> {
  const { host, loaded, row, text } = c;
  if (!row || row.kind === "separator") return;
  if (row.kind === "part") return renamePartFlow(host, row, loaded, text.split(/\r?\n/)[row.line]);
  if (row.stub === "draft") {
    const value = await promptText(host.app, "Rename stub", "Title", row.title);
    if (value === null) return;
    await applyEdit(host.app, loaded.manifest, row.line, expectOf(row, text), (t) => {
      const next = renameStub(t, row.line, value);
      return next === null ? null : { text: next, line: row.line };
    });
    return host.refreshSoon();
  }
  const file = row.path ? host.app.vault.getAbstractFileByPath(row.path) : null;
  if (!(file instanceof TFile)) return;
  const value = await promptText(host.app, "Rename page", "File name", file.basename);
  if (value === null) return;
  const name = sanitiseFileName(value);
  if (name === file.basename) return;
  const dir = file.parent && file.parent.path !== "/" ? `${file.parent.path}/` : "";
  const to = `${dir}${name}.${file.extension}`;
  const taken = host.app.vault.getAbstractFileByPath(to);
  if (taken && taken !== file) return void new Notice(`A file named "${name}" already exists in that folder.`);
  await host.app.fileManager.renameFile(file, to);
  host.refreshSoon();
}
