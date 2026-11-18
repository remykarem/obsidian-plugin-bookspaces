// Obsidian glue for "Convert note into a Bookspace" (SPEC.md section 3b). The planning is in
// explodeParse.ts and explodePlan.ts. The original note is only read, never changed.

import { Notice, TFile, type App, type Plugin, type TAbstractFile } from "obsidian";
import { askLevel } from "./explodeModal";
import { offeredLevels, parseNote, type ParsedNote } from "./explodeParse";
import { planExplode, planSummary, previewBody, renderBookspace, bookspaceText, type ExplodePlan } from "./explodePlan";
import { linkTo } from "../bookCreation/pageCreation";

const NOTHING = "Nothing to split: the note needs headings at two or more levels.";

const vaultPaths = (app: App): string[] => app.vault.getAllLoadedFiles().map((f) => f.path);

const planFor = (app: App, file: TFile, note: ParsedNote, part: number, level: number): ExplodePlan =>
  planExplode({
    note,
    level,
    partLevel: part,
    noteName: file.basename,
    dir: file.parent && !file.parent.isRoot() ? file.parent.path : "",
    existing: vaultPaths(app),
  });

/** Undo: delete what was created, newest first. Best effort. */
async function rollback(app: App, made: TAbstractFile[]): Promise<void> {
  for (const f of [...made].reverse()) {
    try {
      await app.vault.delete(f, true);
    } catch {
      /* leave it; the Notice says what failed */
    }
  }
}

/** Create the folders and notes, then BOOKSPACE.md last. Rolls everything back on failure. */
async function writePlan(app: App, plan: ExplodePlan): Promise<void> {
  const made: TAbstractFile[] = [];
  try {
    for (const folder of plan.folders) made.push(await app.vault.createFolder(folder));
    const created = new Map<string, TFile>();
    for (const f of plan.files) {
      const file = await app.vault.create(f.path, f.content);
      made.push(file);
      created.set(f.path, file);
    }
    const manifest = { path: plan.manifestPath } as TFile; // only its path is used, to write links
    const text = renderBookspace(plan, (path, title) => linkTo(app, created.get(path)!, manifest, title));
    await app.vault.create(plan.manifestPath, text);
  } catch (e) {
    await rollback(app, made);
    throw e;
  }
}

/** The whole flow for one note. Never throws; reports with Notices. `open` shows the new book. */
export async function explodeNote(app: App, file: TFile, open: (root: string) => void): Promise<void> {
  const note = parseNote(await app.vault.read(file));
  const offered = offeredLevels(note);
  if (!offered) return void new Notice(NOTHING);
  const level = await askLevel(app, file.basename, offered.levels, (l) => {
    const plan = planFor(app, file, note, offered.part, l);
    return { text: previewBody(bookspaceText(plan, vaultPaths(app))), counts: planSummary(plan) };
  });
  if (level === null) return;
  const plan = planFor(app, file, note, offered.part, level);
  try {
    await writePlan(app, plan);
  } catch (e) {
    new Notice(`Could not convert "${file.basename}": ${e instanceof Error ? e.message : String(e)}. Nothing was created.`);
    return;
  }
  new Notice(`Created ${plan.files.length} pages, ${plan.folders.length} folders and BOOKSPACE.md in ${plan.bookFolder}.`, 8000);
  open(plan.bookFolder);
}

const isNote = (f: TAbstractFile | null): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md";

/** The file-menu item (desktop right-click, mobile long-press) and the command. */
export function registerExplode(plugin: Plugin, open: (root: string) => void): void {
  const { app } = plugin;
  plugin.registerEvent(
    app.workspace.on("file-menu", (menu, file) => {
      if (!isNote(file)) return;
      menu.addItem((i) =>
        i.setTitle("Convert note into a Bookspace").setIcon("book-open").onClick(() => void explodeNote(app, file, open)),
      );
    }),
  );
  plugin.addCommand({
    id: "explode-note",
    name: "Convert active note into a Bookspace",
    callback: () => {
      const file = app.workspace.getActiveFile();
      if (!isNote(file)) return void new Notice("Open a note to convert first.");
      void explodeNote(app, file, open);
    },
  });
}
