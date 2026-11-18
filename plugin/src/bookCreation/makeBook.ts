// Obsidian glue for "Make this a Bookspace": gathers the folder's files, asks how to start,
// writes BOOKSPACE.md. All text building is in the pure modules.

import { Notice, TFile, TFolder, normalizePath, type App } from "obsidian";
import { convertSummary } from "./convertSummary";
import { askStart, type StartChoice } from "./makeBookModal";
import { SUMMARY_NAME, bookspaceHeader } from "./newBook";
import { refreshTitles, whenIndexed } from "../titles/refreshActions";
import { seedFromFolder } from "./seedFromFolder";
import { MANIFEST_NAME } from "../vault/vaultIndex";

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

function dirOf(folder: TFolder): string {
  return folder.isRoot() ? "" : folder.path;
}

function nameOf(app: App, folder: TFolder): string {
  return folder.isRoot() ? app.vault.getName() : folder.name;
}

/** Vault paths of every file under the folder. */
function filesUnder(folder: TFolder): string[] {
  const out: string[] = [];
  const walk = (f: TFolder) => {
    for (const c of f.children) {
      if (c instanceof TFolder) walk(c);
      else out.push(c.path);
    }
  };
  walk(folder);
  return out;
}

async function buildText(app: App, folder: TFolder, choice: StartChoice): Promise<{ text: string; note: string }> {
  const dir = dirOf(folder);
  if (choice === "empty") return { text: bookspaceHeader(), note: "Open the Bookspaces panel and use the pencil to add entries." };
  if (choice === "folder") {
    const text = seedFromFolder(filesUnder(folder), dir);
    return { text, note: "Entries were seeded from the folder." };
  }
  const summary = app.vault.getAbstractFileByPath(join(dir, SUMMARY_NAME));
  if (!(summary instanceof TFile)) throw new Error(`${SUMMARY_NAME} not found`);
  const prefix = dir ? dir + "/" : "";
  const pages = filesUnder(folder).filter((p) => p.endsWith(".md")).map((p) => p.slice(prefix.length));
  const exists = (rel: string) => app.vault.getAbstractFileByPath(normalizePath(join(dir, rel))) instanceof TFile;
  const r = convertSummary({ summary: await app.vault.read(summary), exists, pages });
  const problems = r.warnings.length ? ` Check: ${r.warnings.join(" | ")}.` : "";
  return { text: r.text, note: `Converted ${r.entries} entries from ${SUMMARY_NAME}.${problems}` };
}

/** After an import: once the pages are indexed, set the titles from them. Returns a sentence for the Notice. */
async function refreshAfterImport(app: App, folder: TFolder, manifest: TFile): Promise<string> {
  const pages = filesUnder(folder)
    .filter((p) => p.endsWith(".md") && p !== manifest.path)
    .map((p) => app.vault.getAbstractFileByPath(p))
    .filter((f): f is TFile => f instanceof TFile);
  const later = "Run Refresh titles from the menu once indexing finishes.";
  if (!(await whenIndexed(app, pages))) return later;
  const n = await refreshTitles(app, manifest, "silent");
  if (n === null) return later;
  return n === 0 ? "Titles already match the pages." : `Refreshed ${n} ${n === 1 ? "title" : "titles"} from the pages.`;
}

/** The whole flow, from a folder. Never throws; reports with Notices. */
export async function makeBook(app: App, folder: TFolder): Promise<void> {
  const dir = dirOf(folder);
  const path = join(dir, MANIFEST_NAME);
  if (app.vault.getAbstractFileByPath(path)) {
    new Notice(`${path} already exists.`);
    return;
  }
  const hasSummary = app.vault.getAbstractFileByPath(join(dir, SUMMARY_NAME)) instanceof TFile;
  const choice = await askStart(app, nameOf(app, folder), hasSummary);
  if (!choice) return;
  try {
    const { text, note } = await buildText(app, folder, choice);
    const manifest = await app.vault.create(path, text);
    const refreshed = choice === "empty" ? "" : ` ${await refreshAfterImport(app, folder, manifest)}`;
    new Notice(`Created ${path}. ${note}${refreshed}`, 12000);
  } catch (e) {
    new Notice(`Could not create ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
