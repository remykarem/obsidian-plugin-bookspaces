// Obsidian-facing helpers for edit mode: guarded atomic writes, small dialogs, page creation.

import { App, FuzzySuggestModal, Modal, Notice, SuggestModal, TAbstractFile, TFile, TFolder, Setting } from "obsidian";
import type { EditResult } from "./edits";
import { linkEntry } from "./edits";
import { planNewPage } from "./newPage";
import { parseSyllabus, walkEntries, type Book, type Entry } from "./parser";
import { makeResolver, pageTitle } from "./vaultIndex";

// ------------------------------------------------------------------ guarded write

/** What we expect to find at a line. `raw` (the exact line text) catches shifted duplicates. */
export type Expect = { type: "entry" | "part" | "separator"; title?: string; raw?: string };

/** What is at this line of the text right now? Used to detect a stale line number. */
export function describeAt(text: string, line: number): Expect | null {
  const book = parseSyllabus(text);
  const raw = text.split(/\r?\n/)[line];
  for (const n of book.nodes) {
    if (n.line === line) {
      return n.type === "separator" ? { type: "separator", raw } : { type: n.type, title: n.title, raw };
    }
  }
  let found: Expect | null = null;
  walkEntries(book.nodes, (e) => {
    if (e.line === line) found = { type: "entry", title: e.title, raw };
  });
  return found;
}

/**
 * Atomic read-modify-write of a SYLLABUS.md. The panel works from line numbers it read earlier;
 * if the file changed since (sync, a hand edit), `expect` no longer matches and nothing is written.
 */
export async function applyEdit(
  app: App,
  manifest: TFile,
  line: number | null,
  expect: Expect | null,
  fn: (text: string) => EditResult | null,
): Promise<EditResult | null> {
  const box: { result: EditResult | null; stale: boolean } = { result: null, stale: false };
  await app.vault.process(manifest, (text) => {
    if (line !== null && expect) {
      const now = describeAt(text, line);
      if (
        !now ||
        now.type !== expect.type ||
        (expect.title !== undefined && now.title !== expect.title) ||
        (expect.raw !== undefined && now.raw !== expect.raw)
      ) {
        box.stale = true;
        return text;
      }
    }
    box.result = fn(text);
    return box.result ? box.result.text : text;
  });
  if (box.stale) new Notice(`${manifest.name} changed since the panel was drawn. Nothing was changed; please try again.`);
  else if (!box.result) new Notice("That change isn't possible here.");
  return box.result;
}

// ------------------------------------------------------------------ dialogs

class TextPrompt extends Modal {
  private value: string;
  private done = false;
  constructor(
    app: App,
    private heading: string,
    private placeholder: string,
    initial: string,
    private resolve: (v: string | null) => void,
  ) {
    super(app);
    this.value = initial;
  }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    const input = this.contentEl.createEl("input", {
      type: "text",
      attr: { placeholder: this.placeholder, enterkeyhint: "done" },
    });
    input.value = this.value;
    input.style.width = "100%";
    input.addEventListener("input", () => (this.value = input.value));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        this.submit();
      }
    });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => b.setButtonText("OK").setCta().onClick(() => this.submit()));
    window.setTimeout(() => input.focus(), 0);
  }
  private submit(): void {
    const v = this.value.trim();
    if (!v) return;
    this.done = true;
    this.resolve(v);
    this.close();
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.done) this.resolve(null);
  }
}

/** Ask for one line of text. Resolves to null when cancelled or empty. */
export function promptText(app: App, heading: string, placeholder = "", initial = ""): Promise<string | null> {
  return new Promise((resolve) => new TextPrompt(app, heading, placeholder, initial, resolve).open());
}

class FilePicker extends FuzzySuggestModal<TFile> {
  private chosen = false;
  constructor(
    app: App,
    private files: TFile[],
    placeholder: string,
    private resolve: (f: TFile | null) => void,
  ) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getItems(): TFile[] {
    return this.files;
  }
  getItemText(f: TFile): string {
    // Search by title as well as by path; show both so similar titles can be told apart.
    const title = pageTitle(this.app, f);
    return title === f.basename ? f.path : `${title}  (${f.path})`;
  }
  onChooseItem(f: TFile): void {
    this.chosen = true;
    this.resolve(f);
  }
  onClose(): void {
    // onChooseItem may run after onClose; give it a tick before reporting "cancelled".
    window.setTimeout(() => {
      if (!this.chosen) this.resolve(null);
    }, 0);
  }
}

export function pickFile(app: App, files: TFile[], placeholder: string): Promise<TFile | null> {
  return new Promise((resolve) => new FilePicker(app, files, placeholder, resolve).open());
}

export interface PlaceTarget {
  label: string;
  /** source line of the part or entry to place under; null means the end of the book */
  line: number | null;
  type?: "part" | "entry";
  title?: string;
  raw?: string;
}

class TargetPicker extends SuggestModal<PlaceTarget> {
  private chosen = false;
  constructor(
    app: App,
    private targets: PlaceTarget[],
    private resolve: (t: PlaceTarget | null) => void,
  ) {
    super(app);
    this.setPlaceholder("Place under…");
  }
  getSuggestions(query: string): PlaceTarget[] {
    const q = query.trim().toLowerCase();
    return q ? this.targets.filter((t) => t.label.toLowerCase().includes(q)) : this.targets;
  }
  renderSuggestion(t: PlaceTarget, el: HTMLElement): void {
    el.setText(t.label);
    el.style.whiteSpace = "pre";
  }
  onChooseSuggestion(t: PlaceTarget): void {
    this.chosen = true;
    this.resolve(t);
  }
  onClose(): void {
    window.setTimeout(() => {
      if (!this.chosen) this.resolve(null);
    }, 0);
  }
}

/** Parts and entries of a book, as places a page can be put under. */
export function placeTargets(book: Book, text: string): PlaceTarget[] {
  const lines = text.split(/\r?\n/);
  const out: PlaceTarget[] = [{ label: "(end of book)", line: null }];
  const visit = (e: Entry, depth: number) => {
    out.push({ label: `${"  ".repeat(depth + 1)}${e.title}`, line: e.line, type: "entry", title: e.title, raw: lines[e.line] });
    e.children.forEach((c) => visit(c, depth + 1));
  };
  for (const n of book.nodes) {
    if (n.type === "part") out.push({ label: `# ${n.title}`, line: n.line, type: "part", title: n.title, raw: lines[n.line] });
    else if (n.type === "entry") visit(n, 0);
  }
  return out;
}

export function pickTarget(app: App, book: Book, text: string): Promise<PlaceTarget | null> {
  return new Promise((resolve) => new TargetPicker(app, placeTargets(book, text), resolve).open());
}

class FolderPicker extends FuzzySuggestModal<TFolder> {
  private chosen = false;
  constructor(
    app: App,
    private folders: TFolder[],
    private resolve: (f: TFolder | null) => void,
  ) {
    super(app);
    this.setPlaceholder("Save the new page in…");
  }
  getItems(): TFolder[] {
    return this.folders;
  }
  getItemText(f: TFolder): string {
    return f.isRoot() ? "/" : f.path;
  }
  onChooseItem(f: TFolder): void {
    this.chosen = true;
    this.resolve(f);
  }
  onClose(): void {
    window.setTimeout(() => {
      if (!this.chosen) this.resolve(null);
    }, 0);
  }
}

// ---------------------------------------------------------------- page creation

const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** Lower-cased path -> file, so existence checks match case-insensitive volumes (macOS, iOS). */
function pathIndex(app: App): Map<string, TAbstractFile> {
  const m = new Map<string, TAbstractFile>();
  for (const f of app.vault.getAllLoadedFiles()) m.set(f.path.toLowerCase(), f);
  return m;
}

/** Create the folder path if needed, reusing existing folders regardless of case. Returns the real path. */
async function ensureFolder(app: App, folder: string): Promise<string> {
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

/** `name.md`, or `name-2.md`, `name-3.md`... whichever is free in `folder` (case-insensitively). */
function uniqueName(app: App, folder: string, fileName: string): string {
  const index = pathIndex(app);
  const base = fileName.replace(/\.md$/i, "");
  for (let n = 1; ; n++) {
    const name = n === 1 ? fileName : `${base}-${n}.md`;
    if (!index.has(join(folder, name).toLowerCase())) return name;
  }
}

/** A link to `file` in the user's own link style. The alias keeps the entry's title. */
export function linkTo(app: App, file: TFile, manifest: TFile, title?: string): string {
  // `[`, `]` and `|` would break the link syntax, so they are dropped from the shown title.
  const clean = title?.replace(/[\[\]|]/g, "").replace(/\s+/g, " ").trim();
  const alias = clean && clean !== file.basename ? clean : undefined;
  return app.fileManager.generateMarkdownLink(file, manifest.path, undefined, alias);
}

/**
 * Create the page for a stub entry at the place `syllabusNewPages` says, turn the entry into
 * a link, and return the new file. Returns null if cancelled or impossible. Nothing is created
 * unless the entry is still where the panel thinks it is, and a page that can't be linked is
 * removed again.
 */
export async function createPageForStub(
  app: App,
  manifest: TFile,
  root: string,
  entry: { line: number; title: string },
): Promise<TFile | null> {
  // Work from the file as it is now, not from what the panel drew earlier.
  const text = await app.vault.read(manifest);
  const now = describeAt(text, entry.line);
  if (!now || now.type !== "entry" || now.title !== entry.title) {
    new Notice(`${manifest.name} changed since the panel was drawn. No page was created; please try again.`);
    return null;
  }
  const book = parseSyllabus(text);
  const resolver = makeResolver(app, manifest);
  const mode = book.options.newPages;
  let folderOverride: string | undefined;

  if (mode === "ask") {
    const inside = (f: TFolder) => root === "" || f.path === root || f.path.startsWith(root + "/");
    const folders = app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && inside(f))
      .sort((a, b) => a.path.localeCompare(b.path));
    const picked = await new Promise<TFolder | null>((resolve) => new FolderPicker(app, folders, resolve).open());
    if (!picked) return null;
    folderOverride = picked.isRoot() ? "" : picked.path;
  }

  const taken = pathIndex(app);
  const plan = planNewPage({
    nodes: book.nodes,
    line: entry.line,
    bookRoot: root,
    mode: mode === "root" ? "root" : "parent",
    folderOverride,
    resolvedPath: (e) => (e.target && e.target.kind !== "external" ? resolver.resolve(e.target)?.path ?? null : null),
    exists: (p) => taken.has(p.toLowerCase()),
  });
  if (!plan) {
    new Notice("This entry already has a page.");
    return null;
  }

  let file: TFile;
  try {
    const folder = await ensureFolder(app, plan.folder);
    file = await app.vault.create(join(folder, uniqueName(app, folder, plan.fileName)), `# ${entry.title}\n`);
  } catch (e) {
    new Notice(`Couldn't create the page: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }

  const link = linkTo(app, file, manifest, entry.title);
  const result = await applyEdit(app, manifest, entry.line, { type: "entry", title: entry.title, raw: now.raw }, (t) =>
    linkEntry(t, entry.line, link),
  );
  if (!result) {
    // The page was only just made and holds nothing but its title, so remove it rather than leave an orphan.
    try {
      await app.vault.delete(file);
    } catch {
      /* leave it; it will show under Unsorted */
    }
    new Notice("The page was not created.");
    return null;
  }
  return file;
}
