// "Move part to another Bookspace…": the Obsidian half (SPEC.md section 6o). The decisions are in
// core/movePart.ts and edits/editOps/partBlock.ts; this picks the target, asks, then does the moves in a
// safe order: folders, then the files (so Obsidian rewrites links everywhere), then the list is copied to
// the target manifest, and only then removed from the source manifest.

import { Notice, TFile, TFolder, type App } from "obsidian";
import { pickFromBooks } from "../../bookCreation/bookPicker";
import { sanitiseFileName } from "../../bookCreation/newPage";
import { ensureFolder, join, linkTo } from "../../bookCreation/pageCreation";
import {
  blockEntries,
  blockMatchesPlan,
  collisionMessage,
  confirmMessage,
  itemsAfter,
  partBlock,
  planMovePart,
  relinkBlock,
  relinkContent,
  type BlockItem,
  type FileMove,
  type MovePlan,
} from "../../core/movePart";
import { appendPartBlock, removePartBlock } from "../../edits/editOps/partBlock";
import { applyEdit, describeAt, matchesExpect } from "../../edits/guardedWrite";
import { bookLabel, isWritable, loadBooks, otherWritableBooks, type LoadedBook } from "../../vault/books";
import { makeResolver } from "../../vault/vaultIndex";
import { expectOf } from "../selection";
import { confirmDialog } from "./dialogs";
import type { MenuHost } from "./menuHost";
import type { CurrentRow } from "../selection";

/** What the flow needs: the same shape as the shared action flows' context. */
export interface MoveCtx {
  host: MenuHost;
  loaded: LoadedBook;
  row: CurrentRow | null;
  /** The manifest text the row's line belongs to. */
  text: string;
}

type Ready = Extract<MovePlan, { kind: "ready" }>;

const dirOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** Move the files in order; if one fails, move back the ones already moved (best effort). */
async function moveFiles(app: App, moves: FileMove[]): Promise<{ failed: FileMove; reason: string; back: number; stuck: FileMove[] } | null> {
  const done: FileMove[] = [];
  for (const m of moves) {
    try {
      const f = app.vault.getAbstractFileByPath(m.from);
      if (!(f instanceof TFile)) throw new Error("the file is not there any more");
      await app.fileManager.renameFile(f, m.to);
      done.push(m);
    } catch (e) {
      const stuck: FileMove[] = [];
      for (const d of done.reverse()) {
        try {
          const f = app.vault.getAbstractFileByPath(d.to);
          if (!(f instanceof TFile)) throw new Error("gone");
          await app.fileManager.renameFile(f, d.from);
        } catch {
          stuck.push(d);
        }
      }
      return { failed: m, reason: e instanceof Error ? e.message : String(e), back: done.length - stuck.length, stuck };
    }
  }
  return null;
}

/** The list of the Part as it should read in the target manifest, from the source text as it is after the moves. */
function targetLines(app: App, text: string, plan: Ready, target: LoadedBook): { lines: string[]; now: string[] } | null {
  const block = partBlock(text, plan.block.start);
  if (!block || !blockMatchesPlan(text, plan)) return null;
  const parsed = blockEntries(text, block);
  const items: BlockItem[] = itemsAfter(plan.entries).map((it, n) => ({ ...it, title: parsed[n].title, titled: parsed[n].titled, target: parsed[n].target }));
  const fileOf = (path: string | null) => {
    const f = path === null ? null : app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? f : null;
  };
  const contentFor = (item: BlockItem): string | null => {
    const file = fileOf(item.path);
    if (!file) return null;
    const finds = item.target?.kind === "wikilink" && app.metadataCache.getFirstLinkpathDest(item.target.link, target.manifest.path)?.path === file.path;
    return relinkContent(item, target.root, !!finds, () => linkTo(app, file, target.manifest, item.titled ? item.title : undefined));
  };
  return { lines: relinkBlock(block.lines, block.start, items, contentFor), now: block.lines };
}

/** After the files moved: copy the list to the target, then remove it from the source. Says what state things are in if a step fails. */
async function moveList(c: MoveCtx, plan: Ready, target: LoadedBook): Promise<boolean> {
  const { host, loaded } = c;
  const app = host.app;
  const moved = plan.moves.length ? `${plan.moves.length} page file(s) were moved` : "no page files were moved";
  const text = await app.vault.read(loaded.manifest);
  const built = targetLines(app, text, plan, target);
  if (!built) {
    new Notice(`${loaded.manifest.name} changed while moving. ${moved}, but "${plan.title}" was not copied to ${bookLabel(app, target)}; move it by hand.`);
    return false;
  }
  const copied = await applyEdit(app, target.manifest, null, null, (t) => appendPartBlock(t, built.lines));
  if (!copied) {
    new Notice(`${moved}, but "${plan.title}" could not be added to ${target.manifest.path}. It is still in ${loaded.manifest.path}; add it to the other Bookspace by hand.`);
    return false;
  }
  const heading = { type: "part" as const, title: plan.title, raw: built.now[0] };
  const removed = await applyEdit(app, loaded.manifest, plan.block.start, heading, (t) => removePartBlock(t, plan.block.start, built.now));
  if (!removed) {
    new Notice(`"${plan.title}" was added to ${bookLabel(app, target)} but could not be removed from ${loaded.manifest.path}. Delete the part there by hand.`);
    return false;
  }
  return true;
}

/** Pick the target, plan, confirm, move. Every refusal is a Notice; Cancel does nothing. */
export async function moveToBookspaceFlow(c: MoveCtx): Promise<void> {
  const { host, loaded, row } = c;
  const app = host.app;
  if (row?.kind !== "part") return;
  if (!isWritable(loaded)) return void new Notice("This Bookspace uses a newer format version than this plugin supports, so it is read-only.");
  const books = await loadBooks(app);
  const others = otherWritableBooks(books, loaded);
  if (!others.length) return void new Notice("There is no other Bookspace to move this part to.");
  const target = await pickFromBooks(app, others, "Move to Bookspace…");
  if (!target) return;
  if (!isWritable(target)) return void new Notice(`${bookLabel(app, target)} uses a newer format version than this plugin supports, so it is read-only.`);

  const text = await app.vault.read(loaded.manifest);
  if (!matchesExpect(describeAt(text, row.line), expectOf(row, c.text))) {
    return void new Notice(`${loaded.manifest.name} changed since the panel was drawn. Nothing was moved; please try again.`);
  }
  const resolver = makeResolver(app, loaded.manifest);
  const all = app.vault.getAllLoadedFiles();
  const plan = planMovePart({
    text,
    partLine: row.line,
    sourceRoot: loaded.root,
    targetRoot: target.root,
    allRoots: books.map((b) => b.root),
    resolve: (t) => resolver.resolve(t)?.path ?? null,
    files: all.filter((f) => f instanceof TFile).map((f) => f.path),
    folders: all.filter((f) => f instanceof TFolder).map((f) => f.path),
    folderName: sanitiseFileName,
  });
  if (plan.kind === "no-part") return void new Notice(`${loaded.manifest.name} changed since the panel was drawn. Nothing was moved; please try again.`);
  if (plan.kind === "blocked") return void new Notice(collisionMessage(plan.collisions), 10000);

  const targetTitle = bookLabel(app, target);
  const message = confirmMessage(plan, targetTitle, join(target.root, sanitiseFileName(plan.title)));
  if (!(await confirmDialog(app, "Move part", message, "Move"))) return;

  for (const m of plan.moves) {
    try {
      await ensureFolder(app, dirOf(m.to));
    } catch (e) {
      return void new Notice(`Nothing was moved: could not make the folder for "${m.to}" (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
  const failure = await moveFiles(app, plan.moves);
  if (failure) {
    const { failed, reason, back, stuck } = failure;
    const state = stuck.length
      ? `${back} moved back; ${stuck.length} could not be moved back and are in ${target.root || "the vault"}: ${stuck.map((s) => s.to).join(", ")}.`
      : "Everything that had moved was put back.";
    host.refreshSoon();
    return void new Notice(`Could not move "${failed.from}" (${reason}). ${state} "${plan.title}" was not changed.`, 10000);
  }
  const ok = await moveList(c, plan, target).catch((e: unknown) => {
    new Notice(`${plan.moves.length} page file(s) were moved, then "${plan.title}" stopped (${e instanceof Error ? e.message : String(e)}). Check ${loaded.manifest.path} and ${target.manifest.path}.`, 10000);
    return false;
  });
  host.refreshSoon();
  if (!ok) return;
  const stay = plan.stays.length ? `, ${plan.stays.length} stayed` : "";
  new Notice(`Moved "${plan.title}" to ${targetTitle} (${plan.moves.length} page${plan.moves.length === 1 ? "" : "s"} moved${stay}).`);
}
