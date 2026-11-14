// Obsidian glue for "Make this a Syllabus book": gathers the folder's files, asks how to start,
// writes SYLLABUS.md. All text building is in the pure modules.

import { Notice, TFile, TFolder, normalizePath, type App } from "obsidian";
import { convertSummary } from "./convertSummary";
import { askStart, type StartChoice } from "./makeBookModal";
import { SUMMARY_NAME, syllabusHeader } from "./newBook";
import { seedFromFolder } from "./seedFromFolder";
import { MANIFEST_NAME } from "./vaultIndex";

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
  const name = nameOf(app, folder);
  if (choice === "empty") return { text: syllabusHeader(name), note: "Open the Syllabus panel and use the pencil to add entries." };
  if (choice === "folder") {
    const text = seedFromFolder(filesUnder(folder), dir, name);
    return { text, note: "Entries were seeded from the folder." };
  }
  const summary = app.vault.getAbstractFileByPath(join(dir, SUMMARY_NAME));
  if (!(summary instanceof TFile)) throw new Error(`${SUMMARY_NAME} not found`);
  const prefix = dir ? dir + "/" : "";
  const pages = filesUnder(folder).filter((p) => p.endsWith(".md")).map((p) => p.slice(prefix.length));
  const exists = (rel: string) => app.vault.getAbstractFileByPath(normalizePath(join(dir, rel))) instanceof TFile;
  const r = convertSummary({ summary: await app.vault.read(summary), title: name, exists, pages });
  const problems = r.warnings.length ? ` Check: ${r.warnings.join(" | ")}.` : "";
  return { text: r.text, note: `Converted ${r.entries} entries from ${SUMMARY_NAME}.${problems}` };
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
    await app.vault.create(path, text);
    new Notice(`Created ${path}. ${note}`, 12000);
  } catch (e) {
    new Notice(`Could not create ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
