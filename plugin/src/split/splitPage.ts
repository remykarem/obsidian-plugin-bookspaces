// Obsidian glue for "Split by heading" (SPEC.md, "Split by heading"). The original page is only read.

import { Notice, TFile, type App, type Plugin, type TAbstractFile } from "obsidian";
import { MANIFEST_NAME, isBookFile } from "../core/manifestName";
import { join, linkTo } from "../bookCreation/pageCreation";
import { askSplitLevel } from "./splitModal";
import { findListing, insertLinks } from "./splitManifest";
import { parseNote } from "../explode/explodeParse";
import { levelChoices, planSplit, type SplitFile } from "./splitPlan";

const NONE = "No heading level has two or more headings";
/** Menus we add to: a note's three-dots menu and the file explorer's right-click menu. */
const SOURCES = ["more-options", "file-explorer-context-menu"];

const folderOf = (file: TFile): string => (file.parent && !file.parent.isRoot() ? file.parent.path : "");

/** Names of the files already in the page's folder, plus BOOKSPACE.md so a section can never become a manifest. */
const namesInFolder = (file: TFile): string[] => [...(file.parent?.children ?? []).map((c) => c.name), MANIFEST_NAME];

async function rollback(app: App, made: TAbstractFile[]): Promise<void> {
  for (const f of [...made].reverse()) {
    try {
      await app.vault.delete(f, true);
    } catch {
      /* best effort */
    }
  }
}

/** Create the files (`made` collects them so the caller can roll back); `create` never overwrites. */
async function createAll(app: App, dir: string, plan: SplitFile[], made: TFile[]): Promise<void> {
  for (const p of plan) made.push(await app.vault.create(join(dir, p.fileName), p.content));
}

/** List the new pages after the original in its book, if it has one. False when the write failed. */
async function listInBook(app: App, file: TFile, made: TFile[], plan: SplitFile[]): Promise<boolean> {
  const listing = await findListing(app, file.path);
  if (!listing) return true;
  const links = made.map((f, i) => linkTo(app, f, listing.loaded.manifest, plan[i].title));
  return insertLinks(app, listing, links);
}

/** The whole flow for one page. Never throws; reports with Notices. */
export async function splitPage(app: App, file: TFile): Promise<void> {
  const note = parseNote(await app.vault.read(file));
  const choices = levelChoices(note);
  if (!choices.length) return void new Notice(NONE);
  const level = await askSplitLevel(app, file.basename, choices);
  if (level === null) return;
  const dir = folderOf(file);
  const plan = planSplit(note, level, namesInFolder(file));
  const made: TFile[] = [];
  try {
    await createAll(app, dir, plan, made);
    if (!(await listInBook(app, file, made, plan))) {
      await rollback(app, made);
      return void new Notice(`Could not split "${file.basename}". Nothing was created.`);
    }
  } catch (e) {
    await rollback(app, made);
    return void new Notice(`Could not split "${file.basename}": ${e instanceof Error ? e.message : String(e)}. Nothing was created.`);
  }
  new Notice(`Created ${made.length} pages`);
}

/** Is this a page we can split: Markdown, and not a BOOKSPACE.md. */
export const isSplittable = (f: unknown): f is TFile =>
  f instanceof TFile && f.extension.toLowerCase() === "md" && !isBookFile(f.name);

export function registerSplit(plugin: Plugin): void {
  const { app } = plugin;
  plugin.registerEvent(
    app.workspace.on("file-menu", (menu, file, source) => {
      if (!SOURCES.includes(source) || !isSplittable(file)) return;
      menu.addItem((i) => i.setTitle("Split by heading…").setIcon("split").onClick(() => void splitPage(app, file)));
    }),
  );
  plugin.addCommand({
    id: "split-by-heading",
    name: "Split page by heading…",
    callback: () => {
      const file = app.workspace.getActiveFile();
      if (!isSplittable(file)) return void new Notice("Open a page to split first.");
      void splitPage(app, file);
    },
  });
}
