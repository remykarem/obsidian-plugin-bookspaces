// Creating the page for a stub entry in the vault, and linking the entry to it.

import { Notice, TFolder, type App, type TAbstractFile, type TFile } from "obsidian";
import { pickFolder } from "../panel/menus/dialogs";
import { linkEntry } from "../edits/edits";
import { applyEdit, describeAt, type Expect } from "../edits/guardedWrite";
import { planNewPage, type NewPagePlan } from "./newPage";
import { parseBookspace, type Book } from "../core/parser";
import { aliasSafe } from "../titles/refreshTitles";
import { makeResolver } from "../vault/vaultIndex";

export type StubEntry = { line: number; title: string };

// ------------------------------------------------------------------ pure helpers

export const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** `name.md`, or `name 2.md`, `name 3.md`... whichever `isTaken` (given a full path) says is free. */
export function firstFreeName(isTaken: (path: string) => boolean, folder: string, fileName: string): string {
  const base = fileName.replace(/\.md$/i, "");
  for (let n = 1; ; n++) {
    const name = n === 1 ? fileName : `${base} ${n}.md`;
    if (!isTaken(join(folder, name))) return name;
  }
}

/** Is `path` the book root or inside it? An empty root means the whole vault. */
export function isInsideRoot(path: string, root: string): boolean {
  return root === "" || path === root || path.startsWith(root + "/");
}

// ------------------------------------------------------------------ vault helpers

/** Lower-cased path -> file, so existence checks match case-insensitive volumes (macOS, iOS). */
function pathIndex(app: App): Map<string, TAbstractFile> {
  const m = new Map<string, TAbstractFile>();
  for (const f of app.vault.getAllLoadedFiles()) m.set(f.path.toLowerCase(), f);
  return m;
}

/** Create the folder path if needed, reusing existing folders regardless of case. Returns the real path. */
export async function ensureFolder(app: App, folder: string): Promise<string> {
  if (!folder) return "";
  const index = pathIndex(app);
  let actual = "";
  for (const seg of folder.split("/")) {
    const candidate = join(actual, seg);
    const hit = index.get(candidate.toLowerCase());
    if (hit) {
      if (!(hit instanceof TFolder)) throw new Error(`"${hit.path}" is a file, not a folder`);
      actual = hit.path;
    } else {
      await app.vault.createFolder(candidate);
      actual = candidate;
      index.set(candidate.toLowerCase(), app.vault.getAbstractFileByPath(candidate) ?? ({} as TAbstractFile));
    }
  }
  return actual;
}

/** `name.md`, or `name 2.md`, `name 3.md`... whichever is free in `folder` (case-insensitively). */
function uniqueName(app: App, folder: string, fileName: string): string {
  const index = pathIndex(app);
  return firstFreeName((p) => index.has(p.toLowerCase()), folder, fileName);
}

/**
 * A link to `file` in the user's own link style. A wikilink stays bare (the nav shows the page's
 * live title); a Markdown link needs text, so it gets the entry's title.
 */
export function linkTo(app: App, file: TFile, manifest: TFile, title?: string): string {
  // `[`, `]` and `|` would break the link syntax, so they are dropped from the shown title.
  const clean = title === undefined ? undefined : aliasSafe(title);
  const bare = app.fileManager.generateMarkdownLink(file, manifest.path);
  if (bare.startsWith("[[")) return bare;
  const alias = clean && clean !== file.basename ? clean : undefined;
  return app.fileManager.generateMarkdownLink(file, manifest.path, undefined, alias);
}

// ------------------------------------------------------------------ createPageForStub steps

/** Re-read the manifest; the entry must still be where the panel thinks. Returns the text and line state, or null. */
async function verifyEntry(app: App, manifest: TFile, entry: StubEntry): Promise<{ text: string; now: Expect } | null> {
  // Work from the file as it is now, not from what the panel drew earlier.
  const text = await app.vault.read(manifest);
  const now = describeAt(text, entry.line);
  if (!now || now.type !== "entry" || now.title !== entry.title) {
    new Notice(`${manifest.name} changed since the panel was drawn. No page was created; please try again.`);
    return null;
  }
  return { text, now };
}

/** For the "ask" mode: let the user choose a folder inside the book. Returns undefined if cancelled. */
async function askFolder(app: App, root: string): Promise<string | undefined> {
  const folders = app.vault
    .getAllLoadedFiles()
    .filter((f): f is TFolder => f instanceof TFolder && isInsideRoot(f.path, root))
    .sort((a, b) => a.path.localeCompare(b.path));
  const picked = await pickFolder(app, folders);
  if (!picked) return undefined;
  return picked.isRoot() ? "" : picked.path;
}

export function planPath(
  app: App,
  manifest: TFile,
  book: Book,
  root: string,
  line: number,
  folderOverride: string | undefined,
  fixedFileName?: string,
): NewPagePlan | null {
  const resolver = makeResolver(app, manifest);
  const taken = pathIndex(app);
  const mode = book.options.newPages;
  return planNewPage({
    nodes: book.nodes,
    line,
    bookRoot: root,
    mode: mode === "root" ? "root" : "parent",
    folderOverride,
    resolvedPath: (e) => (e.target && e.target.kind !== "external" ? resolver.resolve(e.target)?.path ?? null : null),
    exists: (p) => taken.has(p.toLowerCase()),
    fixedFileName,
  });
}

/** Create the folder and file. Notifies and returns null on failure. */
async function createFile(app: App, plan: NewPagePlan): Promise<TFile | null> {
  try {
    const folder = await ensureFolder(app, plan.folder);
    return await app.vault.create(join(folder, uniqueName(app, folder, plan.fileName)), "");
  } catch (e) {
    new Notice(`Couldn't create the page: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** The page was only just made and is empty, so remove it rather than leave an orphan. */
export async function rollbackPage(app: App, file: TFile): Promise<void> {
  try {
    await app.vault.delete(file);
  } catch {
    /* leave it; it will show under Unsorted */
  }
  new Notice("The page was not created.");
}

/**
 * Create the page for a stub entry at the place `bookspaceNewPages` says, turn the entry into
 * a link, and return the new file. Returns null if cancelled or impossible. Nothing is created
 * unless the entry is still where the panel thinks it is, and a page that can't be linked is
 * removed again. `ask: false` skips the folder question in "ask" mode (the caller already chose the parent); `folder` fixes the folder.
 */
export async function createPageForStub(
  app: App,
  manifest: TFile,
  root: string,
  entry: StubEntry,
  opts: { ask?: boolean; folder?: string } = {},
): Promise<TFile | null> {
  const verified = await verifyEntry(app, manifest, entry);
  if (!verified) return null;
  const book = parseBookspace(verified.text);

  let folderOverride: string | undefined = opts.folder;
  if (book.options.newPages === "ask" && opts.ask !== false && folderOverride === undefined) {
    folderOverride = await askFolder(app, root);
    if (folderOverride === undefined) return null;
  }

  const plan = planPath(app, manifest, book, root, entry.line, folderOverride);
  if (!plan) {
    new Notice("This stub already has a page.");
    return null;
  }

  const file = await createFile(app, plan);
  if (!file) return null;

  const link = linkTo(app, file, manifest, entry.title);
  const result = await applyEdit(app, manifest, entry.line, { type: "entry", title: entry.title, raw: verified.now.raw }, (t) =>
    linkEntry(t, entry.line, link),
  );
  if (!result) {
    await rollbackPage(app, file);
    return null;
  }
  return file;
}
