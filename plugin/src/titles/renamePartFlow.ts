import { applyEdit } from "../edits/guardedWrite";
import type { LoadedBook } from "../vault/books";
import { promptText } from "../panel/menus/dialogs";
import { renamePart } from "../edits/edits";
import type { MenuHost } from "../panel/menus/menuHost";
import { partKeyAt } from "../edits/renameKeys";
import type { StructuralRow } from "../panel/rowRenderer";

/** Ask for a new title (pre-filled), rewrite the heading line, and carry the part's saved flip to its new key. */
export async function renamePartFlow(host: MenuHost, row: Extract<StructuralRow, { kind: "part" }>, loaded: LoadedBook, raw: string): Promise<void> {
  const value = await promptText(host.app, "Rename part", "Title", row.title);
  if (value === null) return;
  let oldKey: string | null = null;
  const res = await applyEdit(host.app, loaded.manifest, row.line, { type: "part", title: row.title, raw }, (t) => {
    const text = renamePart(t, row.line, value);
    oldKey = partKeyAt(t, row.line);
    return text === null ? null : { text, line: row.line };
  });
  const newKey = res ? partKeyAt(res.text, row.line) : null;
  if (oldKey && newKey) host.renamedPart(oldKey, newKey);
  host.refreshSoon();
}
